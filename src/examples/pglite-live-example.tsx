import { PGlite } from "@electric-sql/pglite"
import { live } from "@electric-sql/pglite/live"
import {
  PGliteProvider,
  useLiveQuery,
  usePGlite,
} from "@electric-sql/pglite-react"
import { Box, Text, render, useApp } from "ink"
import { useEffect, useRef } from "react"

type DemoTask = {
  id: number
  title: string
}

const tasksQuery = `
  SELECT id, title
  FROM demo_tasks
  ORDER BY id
`

const DemoScreen = () => {
  const { exit } = useApp()
  const database = usePGlite()
  const hasSeededRef = useRef(false)
  const tasksResult = useLiveQuery<DemoTask>(tasksQuery)
  const tasks = tasksResult?.rows ?? []

  useEffect(() => {
    if (hasSeededRef.current) {
      return
    }

    hasSeededRef.current = true
    const seed = async () => {
      await database.exec("DELETE FROM demo_tasks")
      await database.query("INSERT INTO demo_tasks (title) VALUES ($1)", [
        "First task from PGlite hooks demo",
      ])
      await database.query("INSERT INTO demo_tasks (title) VALUES ($1)", [
        "Second task from PGlite hooks demo",
      ])
    }

    void seed()
  }, [database])

  useEffect(() => {
    if (tasks.length < 2) {
      return
    }

    const timeout = setTimeout(() => {
      exit()
    }, 100)

    return () => {
      clearTimeout(timeout)
    }
  }, [exit, tasks.length])

  return (
    <Box flexDirection="column">
      <Text color="cyan">PGlite Live Query Demo</Text>
      {tasks.length === 0 ? (
        <Text dimColor>No tasks yet...</Text>
      ) : (
        tasks.map((task) => <Text key={task.id}>#{task.id} {task.title}</Text>)
      )}
    </Box>
  )
}

const main = async () => {
  const database = await PGlite.create({
    dataDir: "./data/pglite-example",
    extensions: {
      live,
    },
  })

  await database.exec(`
    CREATE TABLE IF NOT EXISTS demo_tasks (
      id BIGSERIAL PRIMARY KEY,
      title TEXT NOT NULL
    );
  `)

  const app = render(
    <PGliteProvider db={database}>
      <DemoScreen />
    </PGliteProvider>,
  )
  await app.waitUntilExit()
}

void main().catch((error) => {
  console.error("PGlite hooks demo failed.", error)
  process.exitCode = 1
})
