import http from "node:http"
import type { DatabaseSync } from "node:sqlite"
import getPort from "get-port"
import { createApp, readRawBody, setResponseStatus, toNodeHandler } from "h3"
import { Webhook } from "svix"
import {
  getPlaneConfig,
  getWebhookServerPort,
  saveWebhookServerPort,
} from "../db/database.js"

export const planeWebhookPath = "/plane/webhook"

export type PlaneWebhookServer = {
  close: () => Promise<void>
  port: number
  portChanged: boolean
}

export type PlaneWebhookEvent =
  | {
      type: "accepted"
    }
  | {
      type: "rejected"
      reason: "missing_secret" | "invalid_signature"
    }
  | {
      type: "invalid_request"
    }

type StartPlaneWebhookServerOptions = {
  onWebhookEvent?: (event: PlaneWebhookEvent) => void
}

const isAddressInUseError = (
  error: unknown,
): error is NodeJS.ErrnoException => {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code === "EADDRINUSE"
  )
}

const listenOnPort = async (server: http.Server, port: number) =>
  new Promise<number>((resolve, reject) => {
    const handleError = (error: Error) => {
      server.removeListener("listening", handleListening)
      reject(error)
    }

    const handleListening = () => {
      server.removeListener("error", handleError)
      const address = server.address()
      if (!address || typeof address === "string") {
        reject(new Error("Unable to resolve webhook server port."))
        return
      }

      resolve(address.port)
    }

    server.once("error", handleError)
    server.once("listening", handleListening)
    server.listen(port, "0.0.0.0")
  })

const closeServer = async (server: http.Server) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error)
        return
      }

      resolve()
    })
  })

const emitWebhookEvent = (
  options: StartPlaneWebhookServerOptions,
  event: PlaneWebhookEvent,
) => {
  if (!options.onWebhookEvent) {
    return
  }

  queueMicrotask(() => {
    try {
      options.onWebhookEvent?.(event)
    } catch (error) {
      console.error("Webhook event handler failed.", error)
    }
  })
}

const isValidSignature = ({
  payload,
  secret,
  headers,
}: {
  payload: Buffer
  secret: string
  headers: Record<string, string>
}) => {
  try {
    const webhook = new Webhook(secret)
    webhook.verify(payload, headers)
    return true
  } catch {
    return false
  }
}

const toWebhookPayload = async (event: Parameters<typeof readRawBody>[0]) => {
  const body = await readRawBody(event, false)
  if (!body) {
    return null
  }

  return Buffer.from(body)
}

const createPlaneWebhookServer = (
  database: DatabaseSync,
  options: StartPlaneWebhookServerOptions,
) => {
  const app = createApp()

  app.get("/healthz", () => {
    return { status: "ok" }
  })

  app.post(planeWebhookPath, async (event) => {
    try {
      const payload = await toWebhookPayload(event)
      if (payload === null) {
        setResponseStatus(event, 400)
        emitWebhookEvent(options, { type: "invalid_request" })
        return { error: "invalid_request" }
      }

      const webhookSecret = getPlaneConfig(database).webhookSecret?.trim() ?? ""
      if (!webhookSecret) {
        setResponseStatus(event, 503)
        emitWebhookEvent(options, {
          type: "rejected",
          reason: "missing_secret",
        })
        return { error: "webhook_secret_not_configured" }
      }

      if (
        !isValidSignature({
          payload,
          secret: webhookSecret,
          headers: Object.fromEntries(event.req.headers.entries()),
        })
      ) {
        setResponseStatus(event, 403)
        emitWebhookEvent(options, {
          type: "rejected",
          reason: "invalid_signature",
        })
        return { error: "invalid_signature" }
      }

      emitWebhookEvent(options, { type: "accepted" })
      return { ok: true }
    } catch {
      setResponseStatus(event, 400)
      emitWebhookEvent(options, { type: "invalid_request" })
      return { error: "invalid_request" }
    }
  })

  app.all("/**", (event) => {
    setResponseStatus(event, 404)
    return { error: "not_found" }
  })

  return http.createServer(toNodeHandler(app))
}

export const startPlaneWebhookServer = async (
  database: DatabaseSync,
  options: StartPlaneWebhookServerOptions = {},
): Promise<PlaneWebhookServer> => {
  const server = createPlaneWebhookServer(database, options)
  const savedPort = getWebhookServerPort(database)
  let resolvedPort: number
  const preferredPort = await getPort({
    host: "0.0.0.0",
    port: savedPort ?? undefined,
  })

  try {
    resolvedPort = await listenOnPort(server, preferredPort)
  } catch (error) {
    if (!isAddressInUseError(error)) {
      throw error
    }

    const fallbackPort = await getPort({ host: "0.0.0.0" })
    resolvedPort = await listenOnPort(server, fallbackPort)
  }

  const portChanged = savedPort !== resolvedPort
  if (portChanged) {
    saveWebhookServerPort(database, resolvedPort)
  }

  return {
    close: () => closeServer(server),
    port: resolvedPort,
    portChanged,
  }
}
