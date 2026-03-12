import type { DatabaseSync } from "node:sqlite"
import { openDatabase } from "../db/database.js"
import type { AppContextValue } from "../hooks/app-context.js"
import { ActionLogService } from "../services/action-log.js"

type CreateAppContextValueOptions = {
  database: DatabaseSync
  fetch?: typeof globalThis.fetch
  useExit?: () => void
  actionLog?: ActionLogService
}

export const createAppContextValue = ({
  database,
  fetch = globalThis.fetch,
  useExit = () => {},
  actionLog = new ActionLogService(),
}: CreateAppContextValueOptions): AppContextValue => {
  return {
    database,
    fetch,
    useExit,
    actionLog,
  }
}

type ManagedDatabase = {
  database: DatabaseSync
  close: () => void
}

export const createManagedDatabase = (
  databasePath?: string,
): ManagedDatabase => {
  const database = openDatabase(databasePath)
  let isClosed = false

  return {
    database,
    close: () => {
      if (isClosed) {
        return
      }

      database.close()
      isClosed = true
    },
  }
}
