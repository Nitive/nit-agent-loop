import { glob, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import builtinCodex from "../../extensions/builtin/codex/index.js";
import builtinKitty from "../../extensions/builtin/kitty/index.js";
import builtinNodejs from "../../extensions/builtin/nodejs/index.js";
import builtinSquid from "../../extensions/builtin/squid/index.js";
import type {
  Extension,
  LoadedExtension,
  NamedExtensionConfigEntry,
  SandboxConfig,
} from "./types.js";

const builtinExtensions = new Map<string, Extension>([
  [builtinCodex.name, builtinCodex],
  [builtinKitty.name, builtinKitty],
  [builtinNodejs.name, builtinNodejs],
  [builtinSquid.name, builtinSquid],
]);

export async function loadConfiguredExtensions(
  config: SandboxConfig,
  workspaceDir: string,
): Promise<LoadedExtension[]> {
  const loadedExtensions: LoadedExtension[] = [];

  for (const entry of config.extensions) {
    if ("name" in entry) {
      loadedExtensions.push(await loadNamedExtension(entry));
      continue;
    }

    const matches = await resolveExtensionMatches(workspaceDir, entry.from);
    for (const match of matches) {
      loadedExtensions.push(await loadExternalExtension(match));
    }
  }

  return loadedExtensions;
}

async function loadNamedExtension(entry: NamedExtensionConfigEntry): Promise<LoadedExtension> {
  const extension = builtinExtensions.get(entry.name);
  if (!extension) {
    throw new Error(`Unknown extension: ${entry.name}`);
  }

  return {
    extension,
    options: entry.options,
    source: entry.name,
  };
}

async function resolveExtensionMatches(workspaceDir: string, pattern: string) {
  const matches: string[] = [];

  for await (const match of glob(pattern, { cwd: workspaceDir })) {
    matches.push(path.resolve(workspaceDir, match));
  }

  matches.sort((left, right) => left.localeCompare(right));
  return matches;
}

async function loadExternalExtension(extensionPath: string): Promise<LoadedExtension> {
  const entrypoint = await resolveExtensionEntrypoint(extensionPath);
  const module = await import(pathToFileURL(entrypoint).href);
  const extension = module.default ?? module.extension;

  assertExtension(extension, entrypoint);

  return {
    extension,
    options: {},
    source: entrypoint,
  };
}

async function resolveExtensionEntrypoint(extensionPath: string) {
  const extensionStats = await stat(extensionPath);
  if (extensionStats.isDirectory()) {
    return path.join(extensionPath, "index.ts");
  }

  if (path.basename(extensionPath) === "index.ts") {
    return extensionPath;
  }

  throw new Error(
    `Extension path must point to a directory containing index.ts or to index.ts directly: ${extensionPath}`,
  );
}

function assertExtension(value: unknown, source: string): asserts value is Extension {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof (value as Extension).name !== "string" ||
    typeof (value as Extension).apply !== "function"
  ) {
    throw new Error(`Extension ${source} does not export a valid Extension.`);
  }
}
