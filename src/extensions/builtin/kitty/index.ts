import type { Extension } from "../../../cli/sandbox/types.js";

const kittyExtension: Extension = {
  name: "builtin:kitty",
  apply(context) {
    context.docker.installation.push(
      "RUN apt-get update && apt-get install -y --no-install-recommends kitty kitty-terminfo",
    );
    context.docker.configuration.push('ENV TERM="xterm-kitty"');
  },
};

export default kittyExtension;
