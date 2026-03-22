import path from "node:path"
import type { Extension } from "../../../cli/sandbox/types.js"
import {dedent} from "ts-dedent"

const nodejsExtension: Extension = {
  name: "builtin:nodejs",
  apply(ctx) {
    ctx.docker.installation
      .push(`RUN curl -fsSL https://deb.nodesource.com/setup_lts.x | bash - && \\
    apt-get install -y nodejs`)

    ctx.docker.addFile({
      path: path.join(ctx.home, ".pnpmrc"),
      content: dedent(`
        store-dir=${ctx.home}/.pnpm/store
        modules-dir=${ctx.home}/.pnpm/node_modules
        global-dir=${ctx.home}/.pnpm/global
        global-bin-dir=${ctx.home}/.local/bin
        state-dir=${ctx.home}/.pnpm
        cache-dir=${ctx.home}/.pnpm/cache
      `),
    })

    ctx.docker.start.push(
      ...[
        `echo "Preparing pnpm..."`,
        `pnpm config set store-dir ~/.pnpm-store --global`,
        `export COREPACK_DEFAULT_TO_LATEST=0`,
        `export COREPACK_ENABLE_DOWNLOAD_PROMPT=0`,
        `mkdir -p ~/.local/bin`,
        `corepack enable`,
        `echo "Installing pnpm..."`,
        `pnpm config set store-dir ~/.pnpm-store --global`,
        `pnpm config set global-bin-dir ~/.local/bin --global`,
      ],
    )
  },
}

export default nodejsExtension
