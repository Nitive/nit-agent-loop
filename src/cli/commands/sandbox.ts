import { Sandbox } from "@nitive/nit-sandbox"

export async function sandboxCommand() {
  const workspaceDir = process.cwd()
  const sandbox = new Sandbox(workspaceDir)
  await sandbox.start()
}
