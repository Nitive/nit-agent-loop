import fsp from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import {
  openDatabase,
  savePlaneConfig,
  saveWebhookServerPort,
} from "../db/database.js"
import {
  planeConfigTopic,
  subscribeDatabaseTopic,
  webhookServerPortTopic,
} from "../db/reactivity.js"
import { cleanupAfterEach } from "../test-helpers/cleanup.js"

describe("database reactivity topics", () => {
  it("notifies plane config subscribers when config is saved", async () => {
    const tempDir = await fsp.mkdtemp(
      path.join(os.tmpdir(), "nit-agent-loop-test-"),
    )
    cleanupAfterEach.addCleanupStep(async () => {
      await fsp.rm(tempDir, { recursive: true, force: true })
    })

    const database = openDatabase(path.join(tempDir, "app.sqlite"))
    cleanupAfterEach.addCleanupStep(() => {
      database.close()
    })

    let notifications = 0
    const unsubscribe = subscribeDatabaseTopic(database, planeConfigTopic, () => {
      notifications += 1
    })

    savePlaneConfig(database, {
      workspaceUrl: "https://plane.example.com/main",
      publicHost: "localhost",
      token: "token-1",
      webhookSecret: "secret-1",
      selectedProjectId: "project-1",
    })

    unsubscribe()
    expect(notifications).toBe(1)
  })

  it("notifies webhook port subscribers when port is saved", async () => {
    const tempDir = await fsp.mkdtemp(
      path.join(os.tmpdir(), "nit-agent-loop-test-"),
    )
    cleanupAfterEach.addCleanupStep(async () => {
      await fsp.rm(tempDir, { recursive: true, force: true })
    })

    const database = openDatabase(path.join(tempDir, "app.sqlite"))
    cleanupAfterEach.addCleanupStep(() => {
      database.close()
    })

    let notifications = 0
    const unsubscribe = subscribeDatabaseTopic(
      database,
      webhookServerPortTopic,
      () => {
        notifications += 1
      },
    )

    saveWebhookServerPort(database, 45123)

    unsubscribe()
    expect(notifications).toBe(1)
  })
})
