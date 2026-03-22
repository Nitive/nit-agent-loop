import { ExtensionContext } from "./index.js";

export interface NamedExtensionConfigEntry {
  name: string;
  options: Record<string, unknown>;
}

export interface ExtensionGlobConfigEntry {
  from: string;
}

export interface SandboxConfig {
  extensions: (NamedExtensionConfigEntry | ExtensionGlobConfigEntry)[];
}

export interface DockerPlan {
  installation: string[];
  configuration: string[];
  start: string[];
}

export interface DockerComposeService {
  [key: string]: unknown;
}

export interface DockerComposeFile {
  [key: string]: unknown;
  services: Record<string, DockerComposeService>;
}

// export interface ExtensionContext {
//   workspaceDir: string;
//   sandboxDir: string;
//   config: SandboxConfig;
//   docker: DockerPlan;
//   dockerCompose: DockerComposeFile;
// }

export interface Extension<TOptions extends Record<string, unknown> = Record<string, unknown>> {
  name: string;
  apply(context: ExtensionContext, options: TOptions): Promise<void> | void;
}

export interface LoadedExtension<TOptions extends Record<string, unknown> = Record<string, unknown>> {
  extension: Extension<TOptions>;
  options: TOptions;
  source: string;
}
