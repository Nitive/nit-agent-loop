import fsp from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { describe, it } from "vitest"
import { createPGliteTasksExample } from "../services/pglite-tasks-example.js"
import { cleanupAfterEach } from "../test-helpers/cleanup.js"

const waitFor = async (
  test: () => boolean,
  timeoutMs = 2_000,
  intervalMs = 25,
) => {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (test()) {
      return
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, intervalMs)
    })
  }

  throw new Error("Timed out while waiting for expected condition.")
}

describe("pglite tasks example", () => {
  it("emits live updates after inserts", async () => {
    const tempDir = await fsp.mkdtemp(
      path.join(os.tmpdir(), "nit-agent-loop-pglite-test-"),
    )
    cleanupAfterEach.addCleanupStep(async () => {
      await fsp.rm(tempDir, { recursive: true, force: true })
    })

    const app = await createPGliteTasksExample(path.join(tempDir, "db"))
    cleanupAfterEach.addCleanupStep(async () => {
      await app.close()
    })

    const snapshots: string[][] = []
    const unsubscribe = await app.subscribe((tasks) => {
      snapshots.push(tasks.map((task) => task.title))
    })
    cleanupAfterEach.addCleanupStep(async () => {
      await unsubscribe()
    })

    await waitFor(() => snapshots.length > 0)
    await app.addTask("Task A")
    await app.addTask("Task B")

    await waitFor(() => {
      const latest = snapshots.at(-1) ?? []
      return latest.includes("Task A") && latest.includes("Task B")
    })
  })
})
