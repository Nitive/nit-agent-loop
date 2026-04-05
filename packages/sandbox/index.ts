import path from "node:path"
import os from "node:os"
import { omit, unique } from "remeda"
import * as fsp from "fs/promises"
import * as yaml from "yaml"
import { z } from "zod"
import dedent from "ts-dedent"

const defaultDockerfile = {
  systemDependencies: [] as string[],
  instructions: [] as string[],
}

class DockerManager {
  public workspaceDir: string = "/workspace"
  public homeDir: string = "/home/user"
  public baseImage: string | undefined
  public systemDependenciesInstallCommands: (
    dependencies: string[],
  ) => string[] = () => []

  private dockerfile = defaultDockerfile

  public addSystemDependencies(dependencies: string[]): void {
    this.dockerfile.systemDependencies = unique([
      ...this.dockerfile.systemDependencies,
      ...dependencies,
    ])
  }

  public addEnv(name: string, value: string): void {
    this.dockerfile.instructions.push(`ENV ${name}=${JSON.stringify(value)}`)
  }

  public addRun(commands: string[]): void {
    this.dockerfile.instructions.push(commands.join(" && \\    "))
  }

  public extendDockerfile(instuction: string): void {
    this.dockerfile.instructions.push(dedent(instuction))
  }

  public prepareDockerfile(): string[] {
    if (!this.baseImage) {
      throw new Error(
        "Base image is required, please use extension with base image, such as @nitive/nit-extension-ubuntu24",
      )
    }

    return [
      `FROM ${this.baseImage}`,
      ...this.systemDependenciesInstallCommands(
        this.dockerfile.systemDependencies,
      ),
      ...this.dockerfile.instructions,
    ]
  }
}

export class ExtensionContext {
  public docker = new DockerManager()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public dockerCompose: any = {}

  constructor(public rootDir: string) {}

  private prepareDockerCompose() {
    return {
      services: {
        agent: {
          build: {
            context: this.rootDir,
            dockerfile: path.join(
              this.rootDir,
              ".nit/.generated/images/agent/Dockerfile",
            ),
          },
          // extra_hosts: ["host.docker.internal:host-gateway"],
          environment: {},
          volumes: [
            `${this.rootDir}:${this.docker.workspaceDir}`,
            `agent-tmp:/tmp`,
            `agent-home:${this.docker.homeDir}`,
          ],
          cpus: Math.min(
            2,
            os.availableParallelism?.() ?? os.cpus().length ?? Infinity,
          ),
          mem_limit: "4g",
        },
      },
      volumes: {
        "agent-tmp": {},
        "agent-home": {},
      },
    }
  }

  public async writeFiles(): Promise<void> {
    await fsp.mkdir(".nit/.generated/images/agent", { recursive: true })
    await fsp.writeFile(".nit/.gitignore", ".generated\n", "utf8")
    await fsp.writeFile(
      ".nit/.generated/images/agent/Dockerfile",
      this.docker.prepareDockerfile().join("\n"),
      "utf8",
    )
    await fsp.writeFile(
      ".nit/.generated/docker-compose.yaml",
      yaml.stringify(this.prepareDockerCompose()),
      "utf8",
    )
  }
}

export interface SandboxExtension<
  TOptions extends Record<string, unknown> = Record<string, unknown>,
> {
  name: string
  apply(context: ExtensionContext, options: TOptions): Promise<void> | void
}

const configSchema = z.object({
  extensions: z
    .object({
      name: z.string(),
    })
    .array(),
})

async function findRootDir(startWithDir: string) {
  try {
    await fsp.access(path.join(startWithDir, ".nit"), fsp.constants.R_OK)
    return startWithDir
  } catch {
    if (startWithDir === "/") {
      return undefined
    }
    const parent = path.dirname(startWithDir)
    return findRootDir(parent)
  }
}

export class Sandbox {
  constructor(public currentDir: string) {}

  public async start() {
    const rootDir = (await findRootDir(this.currentDir)) ?? this.currentDir
    const config = await this.loadConfig(rootDir)
    const ctx = new ExtensionContext(this.currentDir)
    for (const extension of config.extensions) {
      const loadedExtension: { default: SandboxExtension } = await import(
        extension.name
      )
      loadedExtension.default.apply(ctx, omit(extension, ["name"]))
    }

    await ctx.writeFiles()
  }

  private async loadConfig(rootDir: string) {
    return await configSchema.parseAsync(
      yaml.parseDocument(await this.getRawConfig(rootDir)).toJSON(),
    )
  }

  private async getRawConfig(rootDir: string) {
    const configPath = path.join(rootDir, ".nit/nit.yaml")
    try {
      return await fsp.readFile(configPath, "utf8")
    } catch (err) {
      if (err instanceof Error && "code" in err && err.code === "ENOENT") {
        return "{}"
      }
      throw err
    }
  }
}
