import type { Extension } from "../../../cli/sandbox/types.js";

const nodejsExtension: Extension = {
  name: "builtin:nodejs",
  apply(context) {
    context.docker.installation.push(`RUN curl -fsSL https://deb.nodesource.com/setup_lts.x | bash - && \\
    apt-get install -y nodejs && \\
    rm -rf /var/lib/apt/lists/*`);
    context.docker.start.push(`echo "Preparing pnpm..."
pnpm config set store-dir ~/.pnpm-store --global`);
  },
};

export default nodejsExtension;
