import { type Project, type WorkItem } from "@makeplane/plane-node-sdk"
import { PGlite } from "@electric-sql/pglite"
import { live, type PGliteWithLive } from "@electric-sql/pglite/live"

export type AppStateDatabase = PGliteWithLive

export type CachedProjectRow = {
  id: string
  identifier: string | null
  name: string
}

export type CachedTaskRow = {
  id: string
  project_id: string
  sequence_id: number
  name: string
  priority: string | null
  state: string | null
  start_date: string | null
  target_date: string | null
  assignees_count: number
  description_stripped: string | null
}

export type EventLogRow = {
  id: string
  timestamp: string
  message: string
}

export type WebhookStatusTone = "error" | "info" | "success"

export type WebhookStatusRow = {
  text: string
  tone: WebhookStatusTone
  details: string | null
}

const defaultWebhookStatus: WebhookStatusRow = {
  text: "Starting webhook server...",
  tone: "info",
  details: null,
}

const defaultMaxEventLogs = 100

const formatTimestamp = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`

export const createAppStateDatabase = async (): Promise<AppStateDatabase> => {
  const database = await PGlite.create({
    extensions: {
      live,
    },
  })

  await database.exec(`
    CREATE TABLE IF NOT EXISTS plane_projects (
      id TEXT PRIMARY KEY,
      identifier TEXT,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plane_tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      sequence_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      priority TEXT,
      state TEXT,
      start_date TEXT,
      target_date TEXT,
      assignees_count INTEGER NOT NULL DEFAULT 0,
      description_stripped TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_plane_tasks_project_sequence
      ON plane_tasks(project_id, sequence_id);

    CREATE TABLE IF NOT EXISTS app_event_logs (
      id BIGSERIAL PRIMARY KEY,
      timestamp TEXT NOT NULL,
      message TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhook_status (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      text TEXT NOT NULL,
      tone TEXT NOT NULL,
      details TEXT
    );
  `)

  await database.query(
    `
    INSERT INTO webhook_status (id, text, tone, details)
    VALUES (1, $1, $2, $3)
    ON CONFLICT (id) DO NOTHING
    `,
    [
      defaultWebhookStatus.text,
      defaultWebhookStatus.tone,
      defaultWebhookStatus.details,
    ],
  )

  return database
}

export const replaceCachedProjects = async (
  database: AppStateDatabase,
  projects: Project[],
) => {
  await database.transaction(async (tx) => {
    await tx.query("DELETE FROM plane_projects")

    for (const project of projects) {
      await tx.query(
        `
        INSERT INTO plane_projects (id, identifier, name)
        VALUES ($1, $2, $3)
        `,
        [project.id, project.identifier ?? null, project.name],
      )
    }
  })
}

export const replaceCachedTasks = async (
  database: AppStateDatabase,
  projectId: string,
  tasks: WorkItem[],
) => {
  await database.transaction(async (tx) => {
    await tx.query(`DELETE FROM plane_tasks WHERE project_id = $1`, [projectId])

    for (const task of tasks) {
      await tx.query(
        `
        INSERT INTO plane_tasks (
          id,
          project_id,
          sequence_id,
          name,
          priority,
          state,
          start_date,
          target_date,
          assignees_count,
          description_stripped
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `,
        [
          task.id,
          projectId,
          task.sequence_id,
          task.name,
          task.priority ?? null,
          task.state ?? null,
          task.start_date ?? null,
          task.target_date ?? null,
          task.assignees?.length ?? 0,
          task.description_stripped ?? null,
        ],
      )
    }
  })
}

export const appendEventLog = async (
  database: AppStateDatabase,
  message: string,
  maxEntries = defaultMaxEventLogs,
) => {
  const normalizedMessage = message.trim()
  if (!normalizedMessage) {
    return
  }

  await database.transaction(async (tx) => {
    await tx.query(
      `
      INSERT INTO app_event_logs (timestamp, message)
      VALUES ($1, $2)
      `,
      [formatTimestamp(new Date()), normalizedMessage],
    )
    await tx.query(
      `
      DELETE FROM app_event_logs
      WHERE id NOT IN (
        SELECT id
        FROM app_event_logs
        ORDER BY id DESC
        LIMIT $1
      )
      `,
      [maxEntries],
    )
  })
}

export const saveWebhookStatus = async (
  database: AppStateDatabase,
  status: WebhookStatusRow,
) => {
  await database.query(
    `
    INSERT INTO webhook_status (id, text, tone, details)
    VALUES (1, $1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET
      text = excluded.text,
      tone = excluded.tone,
      details = excluded.details
    `,
    [status.text, status.tone, status.details],
  )
}
