import path from "node:path"
import { dedent } from "ts-dedent"
import type { SandboxExtension } from "@nitive/nit-sandbox"

const nodejsExtension: SandboxExtension = {
  name: "builtin:nodejs",
  apply(ctx) {
    ctx.docker.addRun([
      `curl -fsSL https://deb.nodesource.com/setup_lts.x | bash -`,
      `apt-get install -y nodejs`,
    ])

    ctx.docker.addFile({
      path: path.join(ctx.docker.homeDir, ".pnpmrc"),
      content: dedent(`
        store-dir=${ctx.docker.homeDir}/.pnpm/store
        modules-dir=${ctx.docker.homeDir}/.pnpm/node_modules
        global-dir=${ctx.docker.homeDir}/.pnpm/global
        global-bin-dir=${ctx.docker.homeDir}/.local/bin
        state-dir=${ctx.docker.homeDir}/.pnpm
        cache-dir=${ctx.docker.homeDir}/.pnpm/cache
      `),
    })

    ctx.docker.addEnv("COREPACK_DEFAULT_TO_LATEST", "0")
    ctx.docker.addEnv("COREPACK_ENABLE_DOWNLOAD_PROMPT", "0")
    ctx.docker.addRun([`corepack enable`])
  },
}

export default nodejsExtension
