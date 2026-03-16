import path from "node:path"
import { Kysely, sql } from "kysely"
import { SqliteDialect } from "kysely-node-sqlite"
import { DatabaseSync, type SQLInputValue } from "node:sqlite"
import {
  notifyDatabaseTopics,
  planeConfigTopic,
  webhookServerPortTopic,
} from "./reactivity.js"

export const defaultDataDir = path.resolve(process.cwd(), "data")
const defaultDatabasePath = path.join(defaultDataDir, "app.sqlite")

const planeWorkspaceUrlKey = "plane.workspace_url"
const planeTokenKey = "plane.token"
const planeWebhookSecretKey = "plane.webhook_secret"
const planeSelectedProjectIdKey = "plane.selected_project_id"
const planePublicHostKey = "plane.public_host"
const webhookServerPortKey = "webhook.server_port"

type AppDatabaseSchema = {
  app_meta: {
    key: string
    value: string
    updated_at: string
  }
}

const queryBuilders = new WeakMap<DatabaseSync, Kysely<AppDatabaseSchema>>()

const toSqliteParameters = (
  parameters: readonly unknown[],
): SQLInputValue[] => {
  return parameters as SQLInputValue[]
}

const getQueryBuilder = (database: DatabaseSync) => {
  const existing = queryBuilders.get(database)
  if (existing) {
    return existing
  }

  const next = new Kysely<AppDatabaseSchema>({
    dialect: new SqliteDialect({
      database,
      mode: "production",
      pragmaConfig: {
        busyTimeout: 5000,
        foreignKeys: true,
        journalMode: "WAL",
      },
    }),
  })
  queryBuilders.set(database, next)
  return next
}

export type PlaneConfig = {
  workspaceUrl: string | null
  token: string | null
  webhookSecret: string | null
  selectedProjectId: string | null
  publicHost: string
}

export const openDatabase = (databasePath = defaultDatabasePath) => {
  const database = new DatabaseSync(databasePath)

  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  return database
}

export const getMetaValue = (database: DatabaseSync, key: string) => {
  const queryBuilder = getQueryBuilder(database)
  const compiled = queryBuilder
    .selectFrom("app_meta")
    .select("value")
    .where("key", "=", key)
    .compile()
  const row = database
    .prepare(compiled.sql)
    .get(...toSqliteParameters(compiled.parameters)) as { value: string } | undefined

  return row?.value ?? null
}

export const setMetaValue = (
  database: DatabaseSync,
  key: string,
  value: string,
) => {
  const queryBuilder = getQueryBuilder(database)
  const compiled = queryBuilder
    .insertInto("app_meta")
    .values({
      key,
      value,
      updated_at: sql<string>`CURRENT_TIMESTAMP`,
    })
    .onConflict((conflict) =>
      conflict.column("key").doUpdateSet({
        value,
        updated_at: sql<string>`CURRENT_TIMESTAMP`,
      }),
    )
    .compile()

  database.prepare(compiled.sql).run(...toSqliteParameters(compiled.parameters))
}

const deleteMetaValue = (database: DatabaseSync, key: string) => {
  const queryBuilder = getQueryBuilder(database)
  const compiled = queryBuilder
    .deleteFrom("app_meta")
    .where("key", "=", key)
    .compile()
  database.prepare(compiled.sql).run(...toSqliteParameters(compiled.parameters))
}

export const getPlaneConfig = (database: DatabaseSync): PlaneConfig => {
  const publicHostValue = getMetaValue(database, planePublicHostKey)

  return {
    workspaceUrl: getMetaValue(database, planeWorkspaceUrlKey),
    token: getMetaValue(database, planeTokenKey),
    webhookSecret: getMetaValue(database, planeWebhookSecretKey),
    selectedProjectId: getMetaValue(database, planeSelectedProjectIdKey),
    publicHost: publicHostValue?.trim() || "localhost",
  }
}

export const savePlaneConfig = (
  database: DatabaseSync,
  config: {
    workspaceUrl: string
    token: string
    webhookSecret: string | null
    selectedProjectId: string | null
    publicHost: string
  },
) => {
  setMetaValue(database, planeWorkspaceUrlKey, config.workspaceUrl)
  setMetaValue(database, planeTokenKey, config.token)
  if (config.webhookSecret === null) {
    deleteMetaValue(database, planeWebhookSecretKey)
  } else {
    setMetaValue(database, planeWebhookSecretKey, config.webhookSecret)
  }
  setMetaValue(database, planePublicHostKey, config.publicHost || "localhost")
  if (config.selectedProjectId === null) {
    deleteMetaValue(database, planeSelectedProjectIdKey)
  } else {
    setMetaValue(database, planeSelectedProjectIdKey, config.selectedProjectId)
  }

  notifyDatabaseTopics(database, [planeConfigTopic])
}

export const getWebhookServerPort = (database: DatabaseSync) => {
  const rawPort = getMetaValue(database, webhookServerPortKey)
  if (rawPort === null) {
    return null
  }

  const port = Number.parseInt(rawPort, 10)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    return null
  }

  return port
}

export const saveWebhookServerPort = (database: DatabaseSync, port: number) => {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("Webhook server port must be an integer between 1 and 65535.")
  }

  setMetaValue(database, webhookServerPortKey, String(port))
  notifyDatabaseTopics(database, [webhookServerPortTopic])
}
