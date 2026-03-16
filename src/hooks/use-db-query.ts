import type { DatabaseSync } from "node:sqlite"
import { useCallback, useMemo, useRef, useSyncExternalStore } from "react"
import { subscribeDatabaseTopic, type DatabaseTopic } from "../db/reactivity.js"

type UseDbQueryOptions<TValue> = {
  database: DatabaseSync
  topics: DatabaseTopic[]
  query: () => TValue
  isEqual?: (left: TValue, right: TValue) => boolean
}

export const useDbQuery = <TValue>({
  database,
  topics,
  query,
  isEqual = Object.is,
}: UseDbQueryOptions<TValue>): TValue => {
  const queryRef = useRef(query)
  queryRef.current = query
  const isEqualRef = useRef(isEqual)
  isEqualRef.current = isEqual
  const snapshotRef = useRef(query())

  const stableTopics = useMemo(() => [...new Set(topics)], [topics.join("|")])

  const subscribe = useCallback(
    (listener: () => void) => {
      const handleStoreChange = () => {
        const nextSnapshot = queryRef.current()
        if (isEqualRef.current(snapshotRef.current, nextSnapshot)) {
          return
        }

        snapshotRef.current = nextSnapshot
        listener()
      }

      const unsubscribeHandlers = stableTopics.map((topic) =>
        subscribeDatabaseTopic(database, topic, handleStoreChange),
      )

      return () => {
        for (const unsubscribe of unsubscribeHandlers) {
          unsubscribe()
        }
      }
    },
    [database, stableTopics],
  )

  const getSnapshot = useCallback(() => snapshotRef.current, [])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
