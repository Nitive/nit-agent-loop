import { parseArgs } from "node:util";
import { sandboxCommand } from "./cli/commands/sandbox.js";

const args = process.argv.slice(2);

const options = {
  help: { type: "boolean", short: "h" },
} as const;

const { values, positionals } = parseArgs({
  args,
  options,
  strict: false,
  allowPositionals: true,
});

if (values.help || positionals.length === 0) {
  console.log(`
Usage: nit <command> [options]

Commands:
  sandbox  Create a docker sandbox environment based on nit.yaml

Options:
  -h, --help  Show this help message
`);
  process.exit(0);
}

const command = positionals[0];

try {
  switch (command) {
    case "sandbox":
      await sandboxCommand();
      break;
    default:
      console.error(`Unknown command: ${command}`);
      process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
