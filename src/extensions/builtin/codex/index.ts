import type { Extension } from "../../../cli/sandbox/types.js";

const codexExtension: Extension = {
  name: "builtin:codex",
  apply(context) {
    context.docker.start.push(`echo "Installing codex..."
pnpm config set store-dir ~/.pnpm-store --global
pnpm install -g @openai/codex@$(pnpm info @openai/codex --json | jq -r .version)`);
  },
};

export default codexExtension;
