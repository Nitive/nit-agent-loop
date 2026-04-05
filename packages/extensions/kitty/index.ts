import { SandboxExtension } from "@nitive/nit-sandbox"

const kittyExtension: SandboxExtension = {
  name: "builtin:kitty",
  apply(context) {
    context.docker.addSystemDependencies(["kitty", "kitty-terminfo"])
    context.docker.addEnv("TERM", "xterm-kitty")
  },
}

export default kittyExtension
