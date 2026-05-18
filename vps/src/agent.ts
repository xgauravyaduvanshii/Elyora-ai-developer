import crypto from "node:crypto";
import WebSocket from "ws";
import { readConfig, writeConfig } from "./config.js";
import { collectMetadata } from "./metadata.js";
import { envelope } from "./security.js";
import {
  fileList,
  fileDelete,
  fileMkdir,
  fileMove,
  fileRead,
  fileWrite,
  killPort,
  listPorts,
  runCommand,
} from "./operations.js";

type RegisterResponse = {
  data: {
    machineId: string;
    relayUrl: string;
    sessionToken: string;
  };
  success: boolean;
};

function apiBase(serverUrl: string) {
  return `${serverUrl.replace(/\/+$/, "")}/api`;
}

async function postJson<T>(serverUrl: string, path: string, body: unknown, token?: string): Promise<T> {
  const response = await fetch(`${apiBase(serverUrl)}${path}`, {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    method: "POST",
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json() as Promise<T>;
}

export async function registerMachine(options: { apiKey: string; name?: string; serverUrl: string }) {
  const config = await readConfig();
  const metadata = await collectMetadata();
  const signingKey = config.signingKey || crypto.randomUUID();
  const result = await postJson<RegisterResponse>(options.serverUrl, "/infra/vps/register", {
    capabilities: config.capabilities,
    machineName: options.name,
    metadata,
    publicKey: signingKey,
  }, options.apiKey);
  await writeConfig({
    ...config,
    apiKeyPreview: `${options.apiKey.slice(0, 4)}****${options.apiKey.slice(-4)}`,
    machineId: result.data.machineId,
    machineName: options.name || config.machineName || metadata.hostname,
    publicKey: signingKey,
    relayUrl: result.data.relayUrl,
    serverUrl: options.serverUrl.replace(/\/+$/, ""),
    sessionToken: result.data.sessionToken,
    signingKey,
  });
  return result.data;
}

async function handleRequest(request: Record<string, unknown>, send: (type: string, payload: unknown) => void) {
  const config = await readConfig();
  const action = String(request.action || "");
  const id = String(request.id || crypto.randomUUID());
  const payload = (request.payload && typeof request.payload === "object" ? request.payload : {}) as Record<string, unknown>;
  const ok = (data: unknown) => send("result", { data, id, ok: true });
  const fail = (error: unknown) => send("result", { error: error instanceof Error ? error.message : String(error), id, ok: false });

  try {
    if (action === "command.exec") {
      const command = String(payload.command || "");
      await runCommand({
        command,
        cwd: typeof payload.cwd === "string" ? payload.cwd : undefined,
        env: payload.env && typeof payload.env === "object" ? payload.env as Record<string, string> : undefined,
        sudo: payload.sudo === true,
        timeoutMs: typeof payload.timeoutMs === "number" ? payload.timeoutMs : undefined,
      }, config.capabilities, (event) => send("stream", { commandId: id, event }));
      return;
    }
    if (action === "files.list") return ok(await fileList(String(payload.path || ".")));
    if (action === "files.read") return ok(await fileRead(String(payload.path || "."), payload.encoding === "base64" ? "base64" : "utf8"));
    if (action === "files.write") return ok(await fileWrite(String(payload.path || "."), String(payload.content || ""), config.capabilities, payload.append === true, payload.encoding === "base64" ? "base64" : "utf8"));
    if (action === "files.append") return ok(await fileWrite(String(payload.path || "."), String(payload.content || ""), config.capabilities, true, payload.encoding === "base64" ? "base64" : "utf8"));
    if (action === "files.delete") return ok(await fileDelete(String(payload.path || "."), config.capabilities));
    if (action === "files.move") return ok(await fileMove(String(payload.path || "."), String(payload.secondaryPath || ""), config.capabilities));
    if (action === "files.mkdir") return ok(await fileMkdir(String(payload.path || "."), config.capabilities));
    if (action === "ports.list") return ok(await listPorts());
    if (action === "ports.kill") return ok(await killPort(Number(payload.port), config.capabilities));
    throw new Error(`Unsupported action: ${action}`);
  } catch (error) {
    fail(error);
  }
}

export async function connectAgent({ once = false } = {}) {
  const config = await readConfig();
  if (!config.machineId || !config.relayUrl || !config.sessionToken || !config.serverUrl) {
    throw new Error("Run `elyora-vps init --server <url> --api-key <key>` first.");
  }

  let stopped = false;
  let currentWs: WebSocket | null = null;
  process.once("SIGINT", () => {
    stopped = true;
    currentWs?.close();
  });
  const connect = async () => {
    const ws = new WebSocket(config.relayUrl!);
    currentWs = ws;
    const send = (type: string, payload: unknown) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(envelope(config.machineId!, config.sessionToken!, type, payload)));
      }
    };

    ws.on("open", async () => {
      send("auth", {
        capabilities: config.capabilities,
        metadata: await collectMetadata(),
      });
      console.log(`Connected ${config.machineId} to ${config.relayUrl}`);
    });
    ws.on("message", async (data) => {
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(String(data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (message.type === "request" && message.payload && typeof message.payload === "object") {
        await handleRequest(message.payload as Record<string, unknown>, send);
      }
      if (message.type === "error") {
        console.error(`Relay rejected message: ${typeof message.error === "string" ? message.error : "unknown error"}`);
        ws.close();
      }
      if (message.type === "auth.ok") {
        console.log(`Relay authenticated ${config.machineId}`);
      }
    });
    ws.on("close", () => {
      if (once || stopped) return;
      setTimeout(connect, 3000);
    });
    ws.on("error", (error) => {
      console.error(`Relay error: ${error.message}`);
    });
    const heartbeat = setInterval(() => {
      collectMetadata()
        .then((metadata) => send("heartbeat", { metadata }))
        .catch((error) => send("heartbeat", { error: error instanceof Error ? error.message : "metadata failed" }));
    }, 5_000);
    ws.on("close", () => clearInterval(heartbeat));
    return ws;
  };

  return connect();
}
