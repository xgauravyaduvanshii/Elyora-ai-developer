import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { listPorts } from "./metadata.js";
import type { AgentCapabilities } from "./types.js";

const MAX_OUTPUT = Number(process.env.ELYORA_VPS_MAX_OUTPUT_BYTES || 1024 * 1024);
const MAX_FILE = Number(process.env.ELYORA_VPS_MAX_FILE_BYTES || 25 * 1024 * 1024);

function normalizeTarget(target: string) {
  if (!target) throw new Error("Path is required.");
  return path.resolve(target.replace(/^~(?=$|\/)/, os.homedir()));
}

function assertCapability(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

export async function runCommand(params: {
  command: string;
  cwd?: string;
  env?: Record<string, string>;
  sudo?: boolean;
  timeoutMs?: number;
}, capabilities: AgentCapabilities, onEvent?: (event: unknown) => void) {
  assertCapability(capabilities.allowCommandExecution, "Command execution is disabled on this VPS.");
  if (params.sudo) assertCapability(capabilities.sudo, "Remote sudo is not enabled on this VPS.");
  const shellCommand = params.sudo ? `sudo -n ${params.command}` : params.command;
  const child = spawn(shellCommand, {
    cwd: params.cwd,
    env: { ...process.env, ...(params.env || {}) },
    shell: "/bin/bash",
  });
  let stdout = "";
  let stderr = "";
  let captured = 0;
  const limitAppend = (current: string, chunk: Buffer) => {
    captured += chunk.length;
    if (captured > MAX_OUTPUT) return current;
    return current + chunk.toString("utf8");
  };
  const timer = params.timeoutMs ? setTimeout(() => child.kill("SIGTERM"), params.timeoutMs) : null;
  child.stdout.on("data", (chunk: Buffer) => {
    stdout = limitAppend(stdout, chunk);
    onEvent?.({ chunk: chunk.toString("utf8"), stream: "stdout", type: "output" });
  });
  child.stderr.on("data", (chunk: Buffer) => {
    stderr = limitAppend(stderr, chunk);
    onEvent?.({ chunk: chunk.toString("utf8"), stream: "stderr", type: "output" });
  });
  const [code, signal] = await once(child, "exit") as [number | null, NodeJS.Signals | null];
  if (timer) clearTimeout(timer);
  const result = { code, signal, stderr, stdout, truncated: captured > MAX_OUTPUT };
  onEvent?.({ ...result, type: "exit" });
  return result;
}

export async function fileList(target: string) {
  const fullPath = normalizeTarget(target);
  const entries = await readdir(fullPath, { withFileTypes: true });
  return Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(fullPath, entry.name);
    const info = await stat(entryPath);
    return {
      isDirectory: entry.isDirectory(),
      isFile: entry.isFile(),
      modifiedAt: info.mtime.toISOString(),
      name: entry.name,
      path: entryPath,
      size: info.size,
    };
  }));
}

export async function fileRead(target: string, encoding: BufferEncoding | "base64" = "utf8") {
  const fullPath = normalizeTarget(target);
  const info = await stat(fullPath);
  if (info.size > MAX_FILE) throw new Error(`File exceeds max read size of ${MAX_FILE} bytes.`);
  const bytes = await readFile(fullPath);
  return {
    content: encoding === "base64" ? bytes.toString("base64") : bytes.toString(encoding),
    encoding,
    path: fullPath,
    size: bytes.length,
  };
}

export async function fileWrite(target: string, content: string, capabilities: AgentCapabilities, append = false, encoding: BufferEncoding | "base64" = "utf8") {
  assertCapability(capabilities.allowFileWrite, "File write is disabled on this VPS.");
  const fullPath = normalizeTarget(target);
  const bytes = encoding === "base64" ? Buffer.from(content, "base64") : Buffer.from(content, encoding);
  if (bytes.length > MAX_FILE) throw new Error(`File exceeds max write size of ${MAX_FILE} bytes.`);
  if (append) await appendFile(fullPath, bytes);
  else await writeFile(fullPath, bytes, { mode: 0o600 });
  return { path: fullPath, size: bytes.length };
}

export async function fileDelete(target: string, capabilities: AgentCapabilities) {
  assertCapability(capabilities.allowFileDelete, "File delete is disabled on this VPS.");
  const fullPath = normalizeTarget(target);
  await rm(fullPath, { force: false, recursive: true });
  return { path: fullPath };
}

export async function fileMove(from: string, to: string, capabilities: AgentCapabilities) {
  assertCapability(capabilities.allowFileWrite, "File move is disabled because file writes are disabled on this VPS.");
  const source = normalizeTarget(from);
  const destination = normalizeTarget(to);
  await rename(source, destination);
  return { from: source, to: destination };
}

export async function fileMkdir(target: string, capabilities: AgentCapabilities) {
  assertCapability(capabilities.allowFileWrite, "Directory creation is disabled because file writes are disabled on this VPS.");
  const fullPath = normalizeTarget(target);
  await mkdir(fullPath, { recursive: true, mode: 0o700 });
  return { path: fullPath };
}

export async function uploadFile(local: string, remote: string, capabilities: AgentCapabilities) {
  assertCapability(capabilities.allowFileWrite, "File write is disabled on this VPS.");
  const source = normalizeTarget(local);
  const destination = normalizeTarget(remote);
  const info = await stat(source);
  if (info.size > MAX_FILE) throw new Error(`File exceeds max upload size of ${MAX_FILE} bytes.`);
  await mkdir(path.dirname(destination), { recursive: true });
  const reader = createReadStream(source);
  const writer = createWriteStream(destination, { mode: 0o600 });
  reader.pipe(writer);
  await once(writer, "finish");
  return { path: destination, size: info.size };
}

export async function downloadFile(remote: string, local: string) {
  const source = normalizeTarget(remote);
  const destination = normalizeTarget(local);
  const info = await stat(source);
  if (info.size > MAX_FILE) throw new Error(`File exceeds max download size of ${MAX_FILE} bytes.`);
  await mkdir(path.dirname(destination), { recursive: true });
  const reader = createReadStream(source);
  const writer = createWriteStream(destination, { mode: 0o600 });
  reader.pipe(writer);
  await once(writer, "finish");
  return { path: destination, size: info.size };
}

export async function killPort(port: number, capabilities: AgentCapabilities) {
  assertCapability(capabilities.allowPortKill, "Port kill is disabled on this VPS.");
  const ports = await listPorts();
  const match = ports.find((entry) => entry.port === port && entry.pid);
  if (!match?.pid) throw new Error(`No process found for port ${port}.`);
  process.kill(match.pid, "SIGTERM");
  return { killedPid: match.pid, port };
}

export { listPorts };
