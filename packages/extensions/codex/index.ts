import { SandboxExtension } from "@nitive/nit-sandbox"

const codexExtension: SandboxExtension = {
  name: "builtin:codex",
  apply(context) {
    context.docker.addRun([
      `echo "Installing codex..."`,
      `pnpm install -g @openai/codex@latest`,
    ])
  },
}

export default codexExtension
