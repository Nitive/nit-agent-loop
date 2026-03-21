import { spawn } from "node:child_process";
import path from "node:path";
import { generateSandbox } from "../sandbox/generate.js";

export async function sandboxCommand() {
  const workspaceDir = process.cwd();
  const composeFile = path.join(workspaceDir, ".nit/sandbox/docker-compose.yaml");
  await generateSandbox({
    workspaceDir,
    uid: process.getuid?.() ?? 1000,
    gid: process.getgid?.() ?? 1000,
  });

  await ensureDockerUserNamespacesEnabled();

  console.log("Sandbox environment created in .nit/sandbox/");
  console.log("Starting sandbox services...");
  await runInheritedCommand("docker", ["compose", "-f", composeFile, "up", "-d", "--build"]);

  console.log("Attaching to agent container...");
  await runInheritedCommand("docker", ["compose", "-f", composeFile, "exec", "agent", "bash"]);
}

async function ensureDockerUserNamespacesEnabled() {
  if (process.env.NIT_SKIP_USERNS_CHECK === "1") {
    return;
  }

  const securityOptionsOutput = await runCapturedCommand("docker", [
    "info",
    "--format",
    "{{json .SecurityOptions}}",
  ]);
  const securityOptions = JSON.parse(securityOptionsOutput) as unknown;
  const hasUserNamespaces =
    Array.isArray(securityOptions) &&
    securityOptions.some(
      (value) =>
        typeof value === "string" && (value.includes("name=userns") || value.includes("name=rootless")),
    );

  if (!hasUserNamespaces) {
    throw new Error(
      "Docker user namespaces are not enabled. Enable Docker rootless mode or daemon userns-remap, or set NIT_SKIP_USERNS_CHECK=1 to bypass this check.",
    );
  }
}

async function runInheritedCommand(command: string, args: string[]) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} failed with code ${code}`));
    });
  });
}

async function runCapturedCommand(command: string, args: string[]) {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });

    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout.trim());
        return;
      }

      reject(new Error(stderr.trim() || `${command} ${args.join(" ")} failed with code ${code}`));
    });
  });
}
