import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readSandboxConfig } from "../config.js";
import { loadConfiguredExtensions } from "../extensions.js";
import { generateSandbox } from "../generate.js";

const workspaces: string[] = [];

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((workspace) => fsp.rm(workspace, { recursive: true, force: true })));
});

describe("sandbox config and generation", () => {
  it("loads extensions in config order and expands from globs deterministically", async () => {
    const workspaceDir = await createWorkspace();

    await writeFile(
      path.join(workspaceDir, "nit.yaml"),
      `extensions:
  - name: builtin:kitty
  - from: ./extensions/*
  - name: builtin:codex
`,
    );
    await writeFile(
      path.join(workspaceDir, "extensions/z-last/index.ts"),
      `export default {
  name: "external:z-last",
  apply() {},
}
`,
    );
    await writeFile(
      path.join(workspaceDir, "extensions/a-first/index.ts"),
      `export default {
  name: "external:a-first",
  apply() {},
}
`,
    );

    const config = await readSandboxConfig(path.join(workspaceDir, "nit.yaml"));
    const loadedExtensions = await loadConfiguredExtensions(config, workspaceDir);

    expect(loadedExtensions.map(({ extension }) => extension.name)).toEqual([
      "builtin:kitty",
      "external:a-first",
      "external:z-last",
      "builtin:codex",
    ]);
  });

  it("generates sandbox files from the new extension config shape", async () => {
    const workspaceDir = await createWorkspace();

    await writeFile(
      path.join(workspaceDir, "nit.yaml"),
      `extensions:
  - name: builtin:codex
  - name: builtin:kitty
  - name: builtin:squid
    allowed_ips:
      - 127.0.0.1
      - 10.0.0.0/8
    allowed_urls:
      - host.docker.internal
      - .chatgpt.com
      - .openai.com
      - .github.com
      - .githubusercontent.com
      - .npmjs.org
      - .registry.npmjs.org
      - .nodejs.org
      - .pypi.org
      - .pythonhosted.org
      - .mise.jdx.dev
      - .ubuntu.com
      - .archive.ubuntu.com
      - .security.ubuntu.com
  - from: ./extensions/*
`,
    );

    const generated = await generateSandbox({
      workspaceDir,
      uid: 1234,
      gid: 5678,
    });
    const compose = parse(await fsp.readFile(generated.composeFile, "utf8")) as {
      services: Record<string, Record<string, unknown>>;
    };
    const gitignore = await fsp.readFile(path.join(workspaceDir, ".nit/.gitignore"), "utf8");
    const squidAllowedIps = await fsp.readFile(
      path.join(workspaceDir, ".nit/sandbox/squid/allowed-ips.txt"),
      "utf8",
    );
    const squidAllowedDomains = await fsp.readFile(
      path.join(workspaceDir, ".nit/sandbox/squid/allowed-domains.txt"),
      "utf8",
    );

    expect(gitignore).toBe("*\n!.gitignore\n");
    expect(generated.dockerfile).toContain("COPY --chmod=755 .nit/sandbox/start.sh /start.sh");
    expect(generated.dockerfile).toContain("kitty kitty-terminfo");
    expect(generated.dockerfile).toContain('ENV TERM="xterm-kitty"');
    expect(generated.dockerfile.indexOf('if [ -n "$existingUser" ]; then userdel "$existingUser"; fi')).toBeLessThan(
      generated.dockerfile.indexOf('if [ -n "$existingGroup" ]; then groupdel "$existingGroup"; fi'),
    );
    expect(
      generated.dockerfile.split('existingGroup="$(getent group ${GROUP_ID} | cut -d: -f1 || true)"').length - 1,
    ).toBe(2);
    expect(generated.startScript).toContain('echo "Installing codex..."');
    expect(generated.startScript).toContain('echo "1" > /ctmp/started');
    expect(generated.startScript).toContain("exec tail -f /dev/null");
    expect(generated.startScript).not.toContain("exec node -e");
    expect(generated.startScript).toContain("git config --global core.pager delta");
    expect(generated.startScript).toContain("if command -v corepack >/dev/null 2>&1; then");
    expect((compose.services.agent.build as { args: Record<string, string> }).args).toEqual({
      USER_ID: "1234",
      GROUP_ID: "5678",
    });
    expect(
      (
        compose.services.agent.depends_on as Record<string, { condition: string }>
      ).squid.condition,
    ).toBe("service_healthy");
    expect((compose.services.agent.environment as Record<string, string>).HTTP_PROXY).toBe(
      "http://squid:3128",
    );
    expect(compose.services.agent.container_name).toMatch(/^\$\{CONTAINER_NAME:-agent-/);
    expect((compose.services.agent.cpus as number) >= 1).toBe(true);
    expect((compose.services.agent.cpus as number) <= 4).toBe(true);
    expect(compose.services.agent.extra_hosts as string[]).toContain("host.docker.internal:host-gateway");
    expect((compose.services.squid.build as { context: string }).context).toBe("./squid");
    expect(squidAllowedIps.trim().split("\n")).toEqual(["127.0.0.1", "10.0.0.0/8"]);
    expect(squidAllowedDomains).toContain(".openai.com");
    expect(squidAllowedDomains).toContain(".registry.npmjs.org");
    expect(await pathExists(path.join(workspaceDir, "agent/.sock"))).toBe(true);
    expect(((await fsp.stat(path.join(workspaceDir, "agent/.sock"))).mode & 0o777)).toBe(0o777);
    expect(await pathExists(path.join(workspaceDir, "agent/.ssh"))).toBe(true);
    expect(await pathExists(path.join(workspaceDir, "agent/.codex/config.toml"))).toBe(true);
    expect(await pathExists(path.join(workspaceDir, ".agents"))).toBe(true);
  });

  it("creates required agent mount paths for an empty workspace", async () => {
    const workspaceDir = await createWorkspace();

    const generated = await generateSandbox({
      workspaceDir,
      uid: 1234,
      gid: 5678,
    });
    const compose = parse(await fsp.readFile(generated.composeFile, "utf8")) as {
      services: Record<string, Record<string, unknown>>;
    };

    expect(await fsp.readFile(path.join(workspaceDir, "agent/.codex/config.toml"), "utf8")).toBe("");
    expect(await pathExists(path.join(workspaceDir, "agent/.ssh"))).toBe(true);
    expect(await pathExists(path.join(workspaceDir, "agent/.sock"))).toBe(true);
    expect(await pathExists(path.join(workspaceDir, ".agents"))).toBe(true);
    expect(
      (compose.services.agent.volumes as string[]).some((volume) =>
        volume.endsWith("agent/.codex/config.toml:/home/ubuntu/.codex/config.toml"),
      ),
    ).toBe(true);
    expect(compose.services.agent.container_name).toMatch(/^\$\{CONTAINER_NAME:-agent-/);
  });
});

async function createWorkspace() {
  const workspaceDir = await fsp.mkdtemp(path.join(os.tmpdir(), "nit-sandbox-"));
  workspaces.push(workspaceDir);
  return workspaceDir;
}

async function writeFile(filePath: string, content: string) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  await fsp.writeFile(filePath, content);
}

async function pathExists(filePath: string) {
  try {
    await fsp.access(filePath);
    return true;
  } catch {
    return false;
  }
}
