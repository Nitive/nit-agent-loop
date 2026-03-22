import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sandboxCommand } from "./sandbox.js";

const workspaces: string[] = [];
const originalCwd = process.cwd();
const originalPath = process.env.PATH;

afterEach(async () => {
  process.chdir(originalCwd);

  if (originalPath === undefined) {
    delete process.env.PATH;
  } else {
    process.env.PATH = originalPath;
  }

  await Promise.all(workspaces.splice(0).map((workspace) => fsp.rm(workspace, { recursive: true, force: true })));
});

describe("sandboxCommand", () => {
  it("throws a clear error when docker is unavailable", async () => {
    const workspaceDir = await fsp.mkdtemp(path.join(os.tmpdir(), "nit-sandbox-command-"));
    workspaces.push(workspaceDir);
    process.chdir(workspaceDir);
    process.env.PATH = "";

    await expect(sandboxCommand()).rejects.toThrow(
      "`nit sandbox` requires Docker, but `docker` was not found on PATH.",
    );
    await expect(pathExists(path.join(workspaceDir, ".nit/sandbox/docker-compose.yaml"))).resolves.toBe(true);
  });

  it("throws a clear error when docker access is denied", async () => {
    const workspaceDir = await fsp.mkdtemp(path.join(os.tmpdir(), "nit-sandbox-command-"));
    const binDir = path.join(workspaceDir, "bin");
    workspaces.push(workspaceDir);
    process.chdir(workspaceDir);
    await fsp.mkdir(binDir, { recursive: true });
    await fsp.writeFile(
      path.join(binDir, "docker"),
      `#!/bin/sh
echo "permission denied while trying to connect to the docker API at unix:///var/run/docker.sock" >&2
exit 1
`,
      { mode: 0o755 },
    );
    process.env.PATH = `${binDir}:${originalPath ?? ""}`;

    await expect(sandboxCommand()).rejects.toThrow(
      "Docker is installed, but the current user cannot access the Docker daemon.",
    );
  });

  it("still requires user namespaces when the local docker installation supports them", async () => {
    const workspaceDir = await createWorkspace();
    const binDir = path.join(workspaceDir, "bin");
    process.chdir(workspaceDir);
    await fsp.mkdir(binDir, { recursive: true });
    await writeExecutable(
      path.join(binDir, "docker"),
      `#!/bin/sh
if [ "$1" = "info" ]; then
  echo '["name=apparmor","name=seccomp,profile=builtin"]'
  exit 0
fi
exit 0
`,
    );
    await writeExecutable(
      path.join(binDir, "dockerd"),
      `#!/bin/sh
cat <<'EOF'
      --rootless                              Enable rootless mode;
      --userns-remap string                   User/Group setting for user
EOF
`,
    );
    process.env.PATH = `${binDir}:${originalPath ?? ""}`;

    await expect(sandboxCommand()).rejects.toThrow(
      "Docker user namespaces are not enabled. Enable Docker rootless mode or daemon userns-remap",
    );
  });

  it("continues when the local docker installation does not support user namespaces", async () => {
    const workspaceDir = await createWorkspace();
    const binDir = path.join(workspaceDir, "bin");
    process.chdir(workspaceDir);
    await fsp.mkdir(binDir, { recursive: true });
    await writeExecutable(
      path.join(binDir, "docker"),
      `#!/bin/sh
if [ "$1" = "info" ]; then
  echo '["name=apparmor","name=seccomp,profile=builtin"]'
  exit 0
fi
if [ "$1" = "compose" ]; then
  exit 0
fi
exit 0
`,
    );
    await writeExecutable(
      path.join(binDir, "dockerd"),
      `#!/bin/sh
cat <<'EOF'
Docker daemon help output without user namespace support
EOF
`,
    );
    process.env.PATH = `${binDir}:${originalPath ?? ""}`;

    await expect(sandboxCommand()).resolves.toBeUndefined();
    await expect(pathExists(path.join(workspaceDir, ".nit/sandbox/docker-compose.yaml"))).resolves.toBe(true);
  });

  it("prepares an empty workspace for rootless bind mounts and uses a unique compose project name", async () => {
    const workspaceDir = await createWorkspace();
    const binDir = await fsp.mkdtemp(path.join(os.tmpdir(), "nit-sandbox-bin-"));
    const dockerLogPath = path.join(workspaceDir, "docker.log");
    workspaces.push(binDir);
    process.chdir(workspaceDir);
    await fsp.chmod(workspaceDir, 0o700);
    await writeExecutable(
      path.join(binDir, "docker"),
      `#!/bin/sh
printf '%s\\n' "$*" >> "${dockerLogPath}"
if [ "$1" = "info" ]; then
  echo '["name=rootless","name=seccomp,profile=builtin"]'
  exit 0
fi
if [ "$1" = "compose" ]; then
  exit 0
fi
exit 0
`,
    );
    await writeExecutable(
      path.join(binDir, "dockerd"),
      `#!/bin/sh
cat <<'EOF'
      --rootless                              Enable rootless mode;
EOF
`,
    );
    process.env.PATH = `${binDir}:${originalPath ?? ""}`;

    await expect(sandboxCommand()).resolves.toBeUndefined();

    const dockerLog = await fsp.readFile(dockerLogPath, "utf8");
    const workspaceMode = (await fsp.stat(workspaceDir)).mode & 0o777;
    expect(dockerLog).toMatch(/compose -p nit-/);
    expect(workspaceMode & 0o055).toBe(0o055);
  });
});

async function createWorkspace() {
  const workspaceDir = await fsp.mkdtemp(path.join(os.tmpdir(), "nit-sandbox-command-"));
  workspaces.push(workspaceDir);
  return workspaceDir;
}

async function writeExecutable(filePath: string, content: string) {
  await fsp.writeFile(filePath, content, { mode: 0o755 });
}

async function pathExists(filePath: string) {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
}
