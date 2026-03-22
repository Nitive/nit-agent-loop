import { Sandbox } from "@nitive/nit-sandbox"

export async function sandboxCommand() {
  const workspaceDir = process.cwd()
  const sandbox = new Sandbox(workspaceDir)
  await sandbox.start()
  // const composeFile = path.join(workspaceDir, ".nit/sandbox/docker-compose.yaml");
  // const composeProjectName = createComposeProjectName(workspaceDir);
  // await ensureEmptyWorkspaceIsContainerAccessible(workspaceDir);
  // await generateSandbox({
  //   workspaceDir,
  //   uid: process.getuid?.() ?? 1000,
  //   gid: process.getgid?.() ?? 1000,
  // });

  // await ensureDockerUserNamespacesEnabled();

  // console.log("Sandbox environment created in .nit/sandbox/");
  // console.log("Starting sandbox services...");
  // await runInheritedCommand("docker", ["compose", "-p", composeProjectName, "-f", composeFile, "up", "-d", "--build"]);

  // console.log("Attaching to agent container...");
  // await runInheritedCommand("docker", ["compose", "-p", composeProjectName, "-f", composeFile, "exec", "agent", "bash"]);
}

// async function ensureDockerUserNamespacesEnabled() {
//   if (process.env.NIT_SKIP_USERNS_CHECK === "1") {
//     return;
//   }

//   const securityOptionsOutput = await runCapturedCommand("docker", [
//     "info",
//     "--format",
//     "{{json .SecurityOptions}}",
//   ]);
//   const securityOptions = JSON.parse(securityOptionsOutput) as unknown;
//   const hasUserNamespaces =
//     Array.isArray(securityOptions) &&
//     securityOptions.some(
//       (value) =>
//         typeof value === "string" && (value.includes("name=userns") || value.includes("name=rootless")),
//     );

//   if (hasUserNamespaces) {
//     return;
//   }

//   if (!(await dockerInstallationSupportsUserNamespaces())) {
//     console.warn(
//       "Docker user namespaces are not enabled, and this Docker installation does not appear to support rootless mode or daemon userns-remap. Continuing without the user namespace check.",
//     );
//     return;
//   }

//   throw new Error(
//     "Docker user namespaces are not enabled. Enable Docker rootless mode or daemon userns-remap, or set NIT_SKIP_USERNS_CHECK=1 to bypass this check.",
//   );
// }

// async function dockerInstallationSupportsUserNamespaces() {
//   try {
//     const dockerdHelp = await runCapturedCommand("dockerd", ["--help"]);
//     return dockerdHelp.includes("--rootless") || dockerdHelp.includes("--userns-remap");
//   } catch (error) {
//     if (error instanceof Error && error.message === "Required command not found on PATH: dockerd") {
//       return false;
//     }

//     throw error;
//   }
// }

// async function ensureEmptyWorkspaceIsContainerAccessible(workspaceDir: string) {
//   const workspaceEntries = await fsp.readdir(workspaceDir);

//   if (workspaceEntries.length > 0) {
//     return;
//   }

//   const workspaceStat = await fsp.stat(workspaceDir);
//   if (workspaceStat.uid !== (process.getuid?.() ?? workspaceStat.uid)) {
//     return;
//   }

//   const executableByGroupOrOther = (workspaceStat.mode & 0o050) !== 0 || (workspaceStat.mode & 0o005) !== 0;
//   if (executableByGroupOrOther) {
//     return;
//   }

//   await fsp.chmod(workspaceDir, workspaceStat.mode | 0o055);
// }

// function createComposeProjectName(workspaceDir: string) {
//   const workspaceName = path.basename(workspaceDir) || "workspace";
//   const sanitizedWorkspaceName = workspaceName
//     .toLowerCase()
//     .replace(/[^a-z0-9]+/g, "-")
//     .replace(/^-+|-+$/g, "")
//     .slice(0, 24);
//   const hash = createHash("sha256").update(workspaceDir).digest("hex").slice(0, 8);

//   return `nit-${sanitizedWorkspaceName || "workspace"}-${hash}`;
// }

// async function runInheritedCommand(command: string, args: string[]) {
//   await new Promise<void>((resolve, reject) => {
//     const child = spawn(command, args, {
//       stdio: "inherit",
//     });
//     let settled = false;

//     child.on("error", (error) => {
//       if (settled) {
//         return;
//       }

//       settled = true;
//       reject(createCommandError(command, error));
//     });

//     child.on("close", (code) => {
//       if (settled) {
//         return;
//       }

//       settled = true;

//       if (code === 0) {
//         resolve();
//         return;
//       }

//       reject(createCommandFailureError(command, args, "", code));
//     });
//   });
// }

// async function runCapturedCommand(command: string, args: string[]) {
//   return await new Promise<string>((resolve, reject) => {
//     const child = spawn(command, args, {
//       stdio: ["ignore", "pipe", "pipe"],
//     });
//     let stdout = "";
//     let stderr = "";
//     let settled = false;

//     child.stdout.on("data", (chunk) => {
//       stdout += String(chunk);
//     });
//     child.stderr.on("data", (chunk) => {
//       stderr += String(chunk);
//     });

//     child.on("error", (error) => {
//       if (settled) {
//         return;
//       }

//       settled = true;
//       reject(createCommandError(command, error));
//     });

//     child.on("close", (code) => {
//       if (settled) {
//         return;
//       }

//       settled = true;

//       if (code === 0) {
//         resolve(stdout.trim());
//         return;
//       }

//       reject(createCommandFailureError(command, args, stderr, code));
//     });
//   });
// }

// function createCommandError(command: string, error: unknown) {
//   if (isMissingCommandError(error)) {
//     if (command === "docker") {
//       return new Error(
//         "`nit sandbox` requires Docker, but `docker` was not found on PATH. Install Docker or run the command in an environment where Docker is available.",
//       );
//     }

//     return new Error(`Required command not found on PATH: ${command}`);
//   }

//   if (error instanceof Error) {
//     return error;
//   }

//   return new Error(String(error));
// }

// function createCommandFailureError(command: string, args: string[], stderr: string, code: number | null) {
//   const normalizedStderr = stderr.trim();

//   if (
//     command === "docker" &&
//     normalizedStderr.includes("permission denied while trying to connect to the docker API")
//   ) {
//     return new Error(
//       "Docker is installed, but the current user cannot access the Docker daemon. Add the user to the docker group, use Docker rootless mode, or run `nit sandbox` from an environment with Docker access.",
//     );
//   }

//   return new Error(normalizedStderr || `${command} ${args.join(" ")} failed with code ${code}`);
// }

// function isMissingCommandError(error: unknown): error is NodeJS.ErrnoException {
//   return error instanceof Error && "code" in error && error.code === "ENOENT";
// }
