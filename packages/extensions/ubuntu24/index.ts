import type { SandboxExtension } from "@nitive/nit-sandbox"

const ubuntu24Extension: SandboxExtension = {
  name: "builtin:ubuntu24",
  apply(context) {
    context.docker.baseImage = "ubuntu:24.04"
    context.docker.systemDependenciesInstallCommands = (dependencies) => [
      `RUN apt-get update && \\    apt-get install -y ${dependencies.map((dep) => JSON.stringify(dep)).join(" \\    ")}`,
    ]

    context.docker.addSystemDependencies([
      "sudo",
      "ca-certificates",
      "git",
      "openssl",
      "ripgrep",
      "jq",
      "yq",
      "bash",
      "curl",
      "less",
      "vim",
    ])
  },
}

export default ubuntu24Extension
