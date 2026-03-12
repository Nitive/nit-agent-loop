import { describe, expect, it } from "vitest"
import { ActionLogService } from "../services/action-log.js"

describe("action log service", () => {
  it("stores entries and notifies subscribers", () => {
    const service = new ActionLogService(3)
    const snapshots: string[][] = []

    const unsubscribe = service.subscribe((entries) => {
      snapshots.push(entries.map((entry) => entry.message))
    })

    service.log("Opened config")
    service.log("Saved config")
    service.log("Returned to main")
    service.log("Webhook accepted")

    unsubscribe()

    expect(service.getEntries().map((entry) => entry.message)).toEqual([
      "Saved config",
      "Returned to main",
      "Webhook accepted",
    ])
    expect(snapshots.length).toBeGreaterThan(1)
    expect(snapshots.at(-1)).toEqual([
      "Saved config",
      "Returned to main",
      "Webhook accepted",
    ])
  })

  it("ignores blank messages", () => {
    const service = new ActionLogService()
    service.log("   ")
    expect(service.getEntries()).toEqual([])
  })
})
