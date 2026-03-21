import fsp from "node:fs/promises";
import { parse } from "yaml";
import type {
  ExtensionGlobConfigEntry,
  NamedExtensionConfigEntry,
  SandboxConfig,
} from "./types.js";

const builtinExtensionNames = new Set(["codex", "kitty", "nodejs", "squid"]);

interface RawSandboxConfig {
  allowed_ips?: unknown;
  allowed_urls?: unknown;
  extensions?: unknown;
}

export async function readSandboxConfig(configPath: string): Promise<SandboxConfig> {
  const content = await fsp.readFile(configPath, "utf8");
  const rawConfig = (parse(content) ?? {}) as RawSandboxConfig;
  return normalizeSandboxConfig(rawConfig);
}

export function normalizeSandboxConfig(rawConfig: RawSandboxConfig): SandboxConfig {
  const extensions = normalizeExtensionEntries(rawConfig.extensions);
  const allowedIps = toStringArray(rawConfig.allowed_ips, "allowed_ips");
  const allowedUrls = toStringArray(rawConfig.allowed_urls, "allowed_urls");

  if (allowedIps.length > 0 || allowedUrls.length > 0) {
    const squidExtension = extensions.find(
      (entry): entry is NamedExtensionConfigEntry =>
        "name" in entry && entry.name === "builtin:squid",
    );

    if (squidExtension) {
      squidExtension.options = mergeLegacySquidOptions(
        squidExtension.options,
        allowedIps,
        allowedUrls,
      );
    } else {
      extensions.push({
        name: "builtin:squid",
        options: mergeLegacySquidOptions({}, allowedIps, allowedUrls),
      });
    }
  }

  return { extensions };
}

function normalizeExtensionEntries(
  value: unknown,
): (NamedExtensionConfigEntry | ExtensionGlobConfigEntry)[] {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new Error("nit.yaml: extensions must be an array.");
  }

  return value.map((entry, index) => normalizeExtensionEntry(entry, index));
}

function normalizeExtensionEntry(
  value: unknown,
  index: number,
): NamedExtensionConfigEntry | ExtensionGlobConfigEntry {
  if (typeof value === "string") {
    return {
      name: normalizeExtensionName(value),
      options: {},
    };
  }

  if (!isRecord(value)) {
    throw new Error(`nit.yaml: extensions[${index}] must be a string or object.`);
  }

  if (typeof value.from === "string") {
    return { from: value.from };
  }

  if (typeof value.name === "string") {
    const { name, options, ...rest } = value;
    const normalizedOptions = isRecord(options) ? { ...options, ...rest } : rest;

    return {
      name: normalizeExtensionName(name),
      options: normalizedOptions,
    };
  }

  throw new Error(`nit.yaml: extensions[${index}] must define either name or from.`);
}

function normalizeExtensionName(name: string) {
  return builtinExtensionNames.has(name) ? `builtin:${name}` : name;
}

function mergeLegacySquidOptions(
  options: Record<string, unknown>,
  allowedIps: string[],
  allowedUrls: string[],
) {
  const merged = { ...options };

  if (allowedIps.length > 0) {
    merged.allowed_ips = dedupeStrings([
      ...toStringArray(options.allowed_ips, "extensions[].allowed_ips"),
      ...allowedIps,
    ]);
  }

  if (allowedUrls.length > 0) {
    merged.allowed_urls = dedupeStrings([
      ...toStringArray(options.allowed_urls, "extensions[].allowed_urls"),
      ...allowedUrls,
    ]);
  }

  return merged;
}

function toStringArray(value: unknown, fieldName: string) {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`nit.yaml: ${fieldName} must be an array of strings.`);
  }

  return dedupeStrings(value);
}

function dedupeStrings(values: string[]) {
  return [...new Set(values)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
