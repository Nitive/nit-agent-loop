import fsp from "node:fs/promises";
import path from "node:path";
import type { Extension } from "../../../cli/sandbox/types.js";
import { squidConfig, squidDockerfile, squidStartScript } from "./assets.js";

interface SquidOptions extends Record<string, unknown> {
  allowed_ips?: unknown;
  allowed_urls?: unknown;
}

const squidExtension: Extension<SquidOptions> = {
  name: "builtin:squid",
  async apply(context, options) {
    const allowedIps = toStringArray(options.allowed_ips, "builtin:squid.allowed_ips");
    const allowedUrls = toStringArray(options.allowed_urls, "builtin:squid.allowed_urls");
    const squidDir = path.join(context.sandboxDir, "squid");

    await fsp.mkdir(squidDir, { recursive: true });
    await Promise.all([
      fsp.writeFile(path.join(squidDir, "Dockerfile"), squidDockerfile),
      fsp.writeFile(path.join(squidDir, "squid.conf"), squidConfig),
      fsp.writeFile(path.join(squidDir, "start.sh"), squidStartScript),
      fsp.writeFile(path.join(squidDir, "allowed-ips.txt"), allowedIps.join("\n")),
      fsp.writeFile(path.join(squidDir, "allowed-domains.txt"), allowedUrls.join("\n")),
    ]);
    await fsp.chmod(path.join(squidDir, "start.sh"), 0o755);

    context.dockerCompose.services.squid = {
      container_name: "${CONTAINER_NAME:-agent}-squid",
      build: {
        context: "./squid",
      },
      extra_hosts: ["host.docker.internal:host-gateway"],
      networks: ["agent-internal", "agent-egress"],
      healthcheck: {
        test: ["CMD-SHELL", "test -s /run/squid/squid.pid && squid -k check"],
        interval: "10s",
        timeout: "5s",
        retries: 5,
        start_period: "10s",
      },
    };

    const agent = context.dockerCompose.services.agent;
    agent.depends_on = {
      ...normalizeDependsOn(agent.depends_on),
      squid: { condition: "service_healthy" },
    };
    agent.environment = {
      ...toRecord(agent.environment),
      HTTP_PROXY: "http://squid:3128",
      HTTPS_PROXY: "http://squid:3128",
      ALL_PROXY: "http://squid:3128",
      NO_PROXY: "localhost,127.0.0.1,squid",
      http_proxy: "http://squid:3128",
      https_proxy: "http://squid:3128",
      all_proxy: "http://squid:3128",
      no_proxy: "localhost,127.0.0.1,squid",
    };
  },
};

export default squidExtension;

function toStringArray(value: unknown, fieldName: string) {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`${fieldName} must be an array of strings.`);
  }

  return [...new Set(value)];
}

function normalizeDependsOn(value: unknown) {
  if (!value) {
    return {};
  }

  if (!Array.isArray(value) && isRecord(value)) {
    return value;
  }

  throw new Error("agent.depends_on must be an object when builtin:squid is enabled.");
}

function toRecord(value: unknown) {
  if (!value) {
    return {};
  }

  if (isRecord(value)) {
    return value;
  }

  throw new Error("agent.environment must be an object when builtin:squid is enabled.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
