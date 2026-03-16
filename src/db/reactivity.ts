import type { DatabaseSync } from "node:sqlite"

export const planeConfigTopic = "plane.config"
export const webhookServerPortTopic = "webhook.server_port"

export type DatabaseTopic = string

type DatabaseListener = () => void

const listenersByDatabase = new WeakMap<
  DatabaseSync,
  Map<DatabaseTopic, Set<DatabaseListener>>
>()

const getTopicListeners = (
  database: DatabaseSync,
  topic: DatabaseTopic,
): Set<DatabaseListener> => {
  const existingByTopic = listenersByDatabase.get(database)
  if (existingByTopic) {
    const existingListeners = existingByTopic.get(topic)
    if (existingListeners) {
      return existingListeners
    }

    const listeners = new Set<DatabaseListener>()
    existingByTopic.set(topic, listeners)
    return listeners
  }

  const byTopic = new Map<DatabaseTopic, Set<DatabaseListener>>()
  const listeners = new Set<DatabaseListener>()
  byTopic.set(topic, listeners)
  listenersByDatabase.set(database, byTopic)
  return listeners
}

export const subscribeDatabaseTopic = (
  database: DatabaseSync,
  topic: DatabaseTopic,
  listener: DatabaseListener,
) => {
  const listeners = getTopicListeners(database, topic)
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const notifyDatabaseTopics = (
  database: DatabaseSync,
  topics: DatabaseTopic[],
) => {
  if (topics.length === 0) {
    return
  }

  const byTopic = listenersByDatabase.get(database)
  if (!byTopic) {
    return
  }

  const listenersToNotify = new Set<DatabaseListener>()
  for (const topic of topics) {
    const listeners = byTopic.get(topic)
    if (!listeners) {
      continue
    }

    for (const listener of listeners) {
      listenersToNotify.add(listener)
    }
  }

  for (const listener of listenersToNotify) {
    listener()
  }
}
