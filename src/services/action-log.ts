export type ActionLogEntry = {
  id: string
  message: string
  timestamp: string
}

type ActionLogListener = (entries: ActionLogEntry[]) => void

const defaultMaxEntries = 100

const formatTimestamp = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`

export class ActionLogService {
  private entries: ActionLogEntry[] = []
  private listeners = new Set<ActionLogListener>()

  constructor(private readonly maxEntries = defaultMaxEntries) {}

  getEntries() {
    return [...this.entries]
  }

  log(message: string) {
    const normalizedMessage = message.trim()
    if (!normalizedMessage) {
      return
    }

    const entry: ActionLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      message: normalizedMessage,
      timestamp: formatTimestamp(new Date()),
    }
    const nextEntries = [...this.entries, entry]
    this.entries =
      nextEntries.length <= this.maxEntries
        ? nextEntries
        : nextEntries.slice(nextEntries.length - this.maxEntries)

    for (const listener of this.listeners) {
      listener(this.getEntries())
    }
  }

  subscribe(listener: ActionLogListener) {
    this.listeners.add(listener)
    listener(this.getEntries())

    return () => {
      this.listeners.delete(listener)
    }
  }
}
