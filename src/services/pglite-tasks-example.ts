import { PGlite } from "@electric-sql/pglite"
import { live } from "@electric-sql/pglite/live"

type PGliteExampleTask = {
  id: number
  title: string
  created_at: string
}

type TaskListener = (tasks: PGliteExampleTask[]) => void

type PGliteTasksExample = {
  addTask: (title: string) => Promise<void>
  getTasks: () => Promise<PGliteExampleTask[]>
  subscribe: (listener: TaskListener) => Promise<() => Promise<void>>
  close: () => Promise<void>
}

const tasksSelectSql = `
  SELECT id, title, created_at::text AS created_at
  FROM demo_tasks
  ORDER BY id
`

const createSchemaIfMissing = async (database: PGlite) => {
  await database.exec(`
    CREATE TABLE IF NOT EXISTS demo_tasks (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `)
}

export const createPGliteTasksExample = async (
  dataDir?: string,
): Promise<PGliteTasksExample> => {
  const database = await PGlite.create({
    dataDir,
    extensions: {
      live,
    },
  })

  await createSchemaIfMissing(database)

  const getTasks = async () => {
    const result = await database.query<PGliteExampleTask>(tasksSelectSql)
    return result.rows
  }

  return {
    addTask: async (title: string) => {
      const normalizedTitle = title.trim()
      if (!normalizedTitle) {
        throw new Error("Task title cannot be empty.")
      }

      await database.query(
        `INSERT INTO demo_tasks (title) VALUES ($1)`,
        [normalizedTitle],
      )
    },
    getTasks,
    subscribe: async (listener: TaskListener) => {
      const liveQuery = await database.live.query<PGliteExampleTask>(
        tasksSelectSql,
      )

      listener(liveQuery.initialResults.rows)
      const handleUpdate = (results: { rows: PGliteExampleTask[] }) => {
        listener(results.rows)
      }
      liveQuery.subscribe(handleUpdate)

      return async () => {
        await liveQuery.unsubscribe(handleUpdate)
      }
    },
    close: async () => {
      await database.close()
    },
  }
}
