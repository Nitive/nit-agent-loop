import { createHash } from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stringify } from "yaml";
import { readSandboxConfig } from "./config.js";
import { loadConfiguredExtensions } from "./extensions.js";
import type { DockerComposeFile, DockerPlan, ExtensionContext, SandboxConfig } from "./types.js";

const hostCodexAuthPath = "${HOST_CODEX_AUTH:-$HOME/.codex/auth.json}";
const planeWorkspaceUrl = "http://host.docker.internal:10555/main";

export interface GenerateSandboxOptions {
  workspaceDir: string;
  configPath?: string;
  uid?: number;
  gid?: number;
}

export interface GeneratedSandbox {
  config: SandboxConfig;
  sandboxDir: string;
  composeFile: string;
  dockerfile: string;
  startScript: string;
}

export async function generateSandbox(options: GenerateSandboxOptions): Promise<GeneratedSandbox> {
  const workspaceDir = path.resolve(options.workspaceDir);
  const configPath = options.configPath ?? path.join(workspaceDir, "nit.yaml");
  const sandboxRoot = path.join(workspaceDir, ".nit");
  const sandboxDir = path.join(sandboxRoot, "sandbox");
  const uid = options.uid ?? process.getuid?.() ?? 1000;
  const gid = options.gid ?? process.getgid?.() ?? 1000;

  const config = await readConfigOrDefault(configPath);
  await fsp.mkdir(sandboxRoot, { recursive: true });
  await fsp.writeFile(path.join(sandboxRoot, ".gitignore"), "*\n!.gitignore\n");
  await fsp.mkdir(sandboxDir, { recursive: true });
  await ensureAgentMountPaths(workspaceDir);

  const docker = createBaseDockerPlan(uid, gid);
  const dockerCompose = createBaseDockerCompose(workspaceDir, sandboxDir, uid, gid);
  const context: ExtensionContext = {
    workspaceDir,
    sandboxDir,
    config,
    docker,
    dockerCompose,
  };

  const extensions = await loadConfiguredExtensions(config, workspaceDir);
  for (const loadedExtension of extensions) {
    await loadedExtension.extension.apply(context, loadedExtension.options);
  }

  const dockerfile = renderDockerfile(docker);
  const startScript = renderStartScript(docker);
  const composeFile = path.join(sandboxDir, "docker-compose.yaml");

  await fsp.writeFile(path.join(sandboxDir, "Dockerfile"), dockerfile);
  await fsp.writeFile(path.join(sandboxDir, "start.sh"), startScript);
  await fsp.chmod(path.join(sandboxDir, "start.sh"), 0o755);
  await fsp.writeFile(composeFile, stringify(dockerCompose));

  return {
    config,
    sandboxDir,
    composeFile,
    dockerfile,
    startScript,
  };
}

async function readConfigOrDefault(configPath: string) {
  try {
    return await readSandboxConfig(configPath);
  } catch (error) {
    if (isMissingFileError(error)) {
      return { extensions: [] };
    }

    throw error;
  }
}

function createBaseDockerPlan(uid: number, gid: number): DockerPlan {
  return {
    installation: [
      "FROM ubuntu:24.04",
      "ARG DELTA_VERSION=0.18.2",
      `RUN apt-get update && \\
    apt-get install -y --no-install-recommends \\
    ca-certificates git openssl ripgrep jq yq bash curl less openssh-client \\
    openssh-server sudo bat vim socat && \\
    rm -rf /var/lib/apt/lists/*`,
      `RUN arch="$(dpkg --print-architecture)" && \\
    case "$arch" in amd64|arm64) ;; *) echo "Unsupported architecture for git-delta: $arch" >&2; exit 1 ;; esac && \\
    curl -fsSL -o /tmp/git-delta.deb \\
      "https://github.com/dandavison/delta/releases/download/\${DELTA_VERSION}/git-delta_\${DELTA_VERSION}_$arch.deb" && \\
    apt-get update && \\
    apt-get install -y /tmp/git-delta.deb && \\
    rm -f /tmp/git-delta.deb && \\
    rm -rf /var/lib/apt/lists/*`,
      `RUN install -dm 755 /etc/apt/keyrings && \\
    curl -fSs https://mise.jdx.dev/gpg-key.pub -o /etc/apt/keyrings/mise-archive-keyring.asc && \\
    echo "deb [signed-by=/etc/apt/keyrings/mise-archive-keyring.asc] https://mise.jdx.dev/deb stable main" > /etc/apt/sources.list.d/mise.list && \\
    apt-get update && \\
    apt-get install -y mise && \\
    rm -rf /var/lib/apt/lists/*`,
    ],
    configuration: [
      `ARG USER_ID=${uid}`,
      `ARG GROUP_ID=${gid}`,
      `RUN existingGroup="$(getent group \${GROUP_ID} | cut -d: -f1 || true)" && \\
    existingUser="$(getent passwd \${USER_ID} | cut -d: -f1 || true)" && \\
    if [ -n "$existingUser" ]; then userdel "$existingUser"; fi && \\
    existingGroup="$(getent group \${GROUP_ID} | cut -d: -f1 || true)" && \\
    if [ -n "$existingGroup" ]; then groupdel "$existingGroup"; fi && \\
    (userdel ubuntu || echo -n) && \\
    (groupdel ubuntu || echo -n) && \\
    groupadd --gid \${GROUP_ID} --system ubuntu && \\
    useradd --uid \${USER_ID} -s /bin/bash --system --create-home --gid \${GROUP_ID} ubuntu && \\
    echo "ubuntu ALL=NOPASSWD: ALL" >> /etc/sudoers`,
      'COPY --chmod=755 .nit/sandbox/start.sh /start.sh',
      'ENV HOME="/home/ubuntu"',
      'ENV LOCAL_BIN="$HOME/.local/bin"',
      'ENV PNPM_HOME="$HOME/.local/pnpm/bin"',
      'ENV PATH="$PATH:$LOCAL_BIN:$PNPM_HOME"',
      "WORKDIR /app",
      "USER ubuntu",
      'HEALTHCHECK --start-interval=1s CMD ["cat", "/ctmp/started"]',
      'ENTRYPOINT ["/start.sh"]',
    ],
    start: [],
  };
}

function createBaseDockerCompose(
  workspaceDir: string,
  sandboxDir: string,
  uid: number,
  gid: number,
): DockerComposeFile {
  const cpuLimit = Math.min(4, Math.max(1, getAvailableCpuCount()));
  const containerName = createDefaultContainerName(workspaceDir);

  return {
    services: {
      agent: {
        container_name: `\${CONTAINER_NAME:-${containerName}}`,
        build: {
          context: relativeDockerPath(sandboxDir, workspaceDir),
          dockerfile: relativeDockerPath(workspaceDir, path.join(sandboxDir, "Dockerfile")),
          args: {
            USER_ID: String(uid),
            GROUP_ID: String(gid),
          },
        },
        extra_hosts: ["host.docker.internal:host-gateway"],
        environment: {
          NIT_PLANE_WORKSPACE: planeWorkspaceUrl,
        },
        stdin_open: true,
        tty: true,
        networks: ["agent-internal"],
        volumes: [
          `${relativeDockerPath(sandboxDir, workspaceDir)}:/app`,
          "agent-tmp:/tmp",
          "agent-home:/home/ubuntu",
          `${relativeDockerPath(sandboxDir, path.join(workspaceDir, "agent/.ssh"))}:/home/ubuntu/.ssh`,
          `${relativeDockerPath(sandboxDir, path.join(workspaceDir, "agent/.sock"))}:/run/agent-sock`,
          `${relativeDockerPath(sandboxDir, path.join(workspaceDir, "agent/.codex/config.toml"))}:/home/ubuntu/.codex/config.toml`,
          `${relativeDockerPath(sandboxDir, path.join(workspaceDir, ".agents"))}:/home/ubuntu/.agents`,
          `${hostCodexAuthPath}:/home/ubuntu/.codex/auth.json:ro`,
        ],
        cpus: cpuLimit,
        mem_limit: "5g",
      },
    },
    volumes: {
      "agent-tmp": {
        name: `${containerName}-tmp`,
      },
      "agent-home": {
        name: `${containerName}-home`,
      },
    },
    networks: {
      "agent-internal": {
        name: `${containerName}-internal`,
        internal: true,
      },
      "agent-egress": {
        name: `${containerName}-egress`,
      },
    },
  };
}

function getAvailableCpuCount() {
  return os.availableParallelism?.() ?? os.cpus().length ?? 1;
}

function createDefaultContainerName(workspaceDir: string) {
  const workspaceName = path.basename(workspaceDir) || "workspace";
  const sanitizedWorkspaceName = workspaceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const hash = createHash("sha256").update(workspaceDir).digest("hex").slice(0, 8);

  return `agent-${sanitizedWorkspaceName || "workspace"}-${hash}`;
}

function renderDockerfile(docker: DockerPlan) {
  return `${[...docker.installation, "", ...docker.configuration].join("\n").trim()}\n`;
}

function renderStartScript(docker: DockerPlan) {
  const blocks = [...createBaseStartScriptBlocks(), ...docker.start, createStartScriptTail()]
    .filter((block) => block.trim().length > 0)
    .join("\n\n");

  return `${blocks.trim()}\n`;
}

function createBaseStartScriptBlocks() {
  return [
    `#!/usr/bin/env bash
set -euo pipefail`,
    `sudo mkdir -p /tmp
sudo chmod 1777 /tmp

sudo mkdir -p /ctmp
sudo chmod 1777 /ctmp`,
    `sudo chown "$(id -u):$(id -g)" ~
sudo chmod 700 ~
find ~ -type d -user root -print0 | xargs -0 -r -I{} sudo chown "$(id -u):$(id -g)" "{}"`,
    `echo "Setting configuration..."
git config --global core.pager delta
git config --global interactive.diffFilter "delta --color-only"
git config --global delta.navigate true`,
    `echo "Installing mise dependencies"
mise install
eval "$(mise activate bash)"`,
    `export COREPACK_DEFAULT_TO_LATEST=0
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
mkdir -p ~/.local/bin
if command -v corepack >/dev/null 2>&1; then
  corepack enable
fi`,
    `cat <<'EOF' > ~/.bash_aliases
eval "$(mise activate bash)"

alias ll='ls -lA'

set -o vi
EOF`,
  ];
}

function createStartScriptTail() {
  return `mkdir -p ~/.ssh

if [ ! -f ~/.ssh/id.pub ]; then
  ssh-keygen -t ed25519 -f ~/.ssh/id -N ''
fi

if [ ! -f ~/.ssh/authorized_keys ]; then
  cat ~/.ssh/id.pub > ~/.ssh/authorized_keys
fi

sshEnvFile=~/.ssh/environment
{
  while IFS= read -r -d '' entry; do
    variable="\${entry%%=*}"
    value="\${entry#*=}"

    if [[ ! "$variable" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      continue
    fi

    if [[ "$value" == *$'\\n'* ]]; then
      continue
    fi

    printf '%s=%s\\n' "$variable" "$value"
  done < /proc/1/environ
} > "$sshEnvFile"
chmod 600 "$sshEnvFile"

cat <<EOF > ~/.ssh/container-known-hosts
agent-unix $(cat /etc/ssh/ssh_host_ed25519_key.pub)
EOF

sudo sed -i 's/#PasswordAuthentication yes/PasswordAuthentication no/g' /etc/ssh/sshd_config
sudo sed -i 's/^#PermitUserEnvironment no$/PermitUserEnvironment yes/g' /etc/ssh/sshd_config

sudo mkdir -p /run/sshd
sudo /usr/sbin/sshd

socketPath="/run/agent-sock/ssh.sock"
mkdir -p "$(dirname "$socketPath")"
rm -f "$socketPath"
socat UNIX-LISTEN:"$socketPath",fork,unlink-early,mode=600 TCP:127.0.0.1:22 &

for _ in $(seq 1 50); do
  if [ -S "$socketPath" ]; then
    break
  fi
  sleep 0.1
done

if [ ! -S "$socketPath" ]; then
  echo "Failed to create SSH unix socket at $socketPath" >&2
  exit 1
fi

echo "1" > /ctmp/started
echo "Started"

exec tail -f /dev/null`;
  }

async function ensureAgentMountPaths(workspaceDir: string) {
  const socketDir = path.join(workspaceDir, "agent/.sock");
  await Promise.all([
    fsp.mkdir(socketDir, { recursive: true }),
    fsp.mkdir(path.join(workspaceDir, "agent/.ssh"), { recursive: true }),
    fsp.mkdir(path.join(workspaceDir, "agent/.codex"), { recursive: true }),
    fsp.mkdir(path.join(workspaceDir, ".agents"), { recursive: true }),
  ]);
  await fsp.chmod(socketDir, 0o777);
  await ensureFile(path.join(workspaceDir, "agent/.codex/config.toml"));
}

async function ensureFile(filePath: string) {
  try {
    await fsp.access(filePath);
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error;
    }

    await fsp.writeFile(filePath, "");
  }
}

function relativeDockerPath(fromPath: string, toPath: string) {
  return path.relative(fromPath, toPath).split(path.sep).join("/");
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
