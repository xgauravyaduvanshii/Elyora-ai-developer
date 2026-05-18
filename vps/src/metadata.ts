import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import type { AgentMetadata, PortInfo } from "./types.js";

const execFileAsync = promisify(execFile);
let cachedPublicIp: { checkedAt: number; value: string | null } | null = null;
let cachedGpuInfo: { checkedAt: number; value: Awaited<ReturnType<typeof gpuInfo>> } | null = null;

async function command(command: string, args: string[], timeout = 5000) {
  try {
    const result = await execFileAsync(command, args, { timeout });
    return result.stdout.trim();
  } catch {
    return "";
  }
}

export async function hasPasswordlessSudo() {
  try {
    await execFileAsync("sudo", ["-n", "true"], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function diskBytes(path = "/") {
  const output = await command("df", ["-B1", path]);
  const line = output.split(/\n/)[1];
  const parts = line?.trim().split(/\s+/);
  return parts?.[1] ? Number(parts[1]) : null;
}

export async function diskUsage(path = "/") {
  const output = await command("df", ["-B1", path]);
  const line = output.split(/\n/)[1];
  const parts = line?.trim().split(/\s+/);
  const total = parts?.[1] ? Number(parts[1]) : null;
  const used = parts?.[2] ? Number(parts[2]) : null;
  const free = parts?.[3] ? Number(parts[3]) : null;
  const percent = total && used !== null ? Math.round((used / total) * 1000) / 10 : null;
  return { free, percent, total, used };
}

async function gpuInfo() {
  const nvidia = await command("nvidia-smi", [
    "--query-gpu=name,utilization.gpu,memory.used,memory.total",
    "--format=csv,noheader,nounits",
  ]);
  if (nvidia) {
    const devices = nvidia.split(/\n/).filter(Boolean).map((line) => {
      const [name, utilization, memoryUsed, memoryTotal] = line.split(",").map((part) => part.trim());
      return {
        memoryTotalMiB: Number(memoryTotal) || null,
        memoryUsedMiB: Number(memoryUsed) || null,
        name,
        utilizationPercent: Number(utilization) || null,
      };
    });
    return { count: devices.length, devices, present: devices.length > 0 };
  }
  const pci = await command("lspci", []);
  const devices = pci
    .split(/\n/)
    .filter((line) => /vga|3d controller|display/i.test(line) && /nvidia|amd|ati|intel/i.test(line))
    .map((line) => ({ name: line.replace(/^\S+\s+/, "") }));
  return { count: devices.length, devices, present: devices.length > 0 };
}

async function cachedGpu() {
  if (cachedGpuInfo && Date.now() - cachedGpuInfo.checkedAt < 60_000) return cachedGpuInfo.value;
  const value = await gpuInfo();
  cachedGpuInfo = { checkedAt: Date.now(), value };
  return value;
}

function cpuSnapshot() {
  const cpus = os.cpus();
  const totals = cpus.map((cpu) => {
    const times = cpu.times;
    const idle = times.idle;
    const total = times.user + times.nice + times.sys + times.idle + times.irq;
    return { idle, total };
  });
  const idle = totals.reduce((sum, item) => sum + item.idle, 0);
  const total = totals.reduce((sum, item) => sum + item.total, 0);
  return { idle, total };
}

async function cpuUsagePercent() {
  const first = cpuSnapshot();
  await new Promise((resolve) => setTimeout(resolve, 150));
  const second = cpuSnapshot();
  const idle = second.idle - first.idle;
  const total = second.total - first.total;
  if (total <= 0) return null;
  return Math.round(Math.max(0, Math.min(100, (1 - idle / total) * 100)) * 10) / 10;
}

export async function publicIp() {
  if (cachedPublicIp && Date.now() - cachedPublicIp.checkedAt < 60_000) return cachedPublicIp.value;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch("https://api.ipify.org?format=text", { signal: controller.signal });
    const value = response.ok ? (await response.text()).trim() : null;
    cachedPublicIp = { checkedAt: Date.now(), value };
    return value;
  } catch {
    cachedPublicIp = { checkedAt: Date.now(), value: null };
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export function privateIp() {
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === "IPv4" && !address.internal) return address.address;
    }
  }
  return null;
}

export async function listPorts(): Promise<PortInfo[]> {
  const ss = await command("ss", ["-ltnup"]);
  const lines = ss.split(/\n/).slice(1);
  const ports: PortInfo[] = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    const protocol = parts[0]?.toLowerCase();
    const local = parts[4] || "";
    const processInfo = parts.slice(6).join(" ");
    const match = local.match(/(?:\[.*\]|[^:]+):(\d+)$/);
    const port = match ? Number(match[1]) : NaN;
    if (!protocol || !Number.isFinite(port)) continue;
    const pid = Number(processInfo.match(/pid=(\d+)/)?.[1]);
    const commandName = processInfo.match(/users:\(\("([^"]+)"/)?.[1];
    ports.push({
      command: commandName,
      host: local.replace(/:\d+$/, ""),
      pid: Number.isFinite(pid) ? pid : undefined,
      port,
      protocol,
    });
  }
  return ports;
}

export async function collectMetadata(): Promise<AgentMetadata> {
  const disk = await diskUsage();
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
  const usedMemory = totalMemory - freeMemory;
  return {
    arch: os.arch(),
    cpuCount: os.cpus().length,
    cpuUsagePercent: await cpuUsagePercent(),
    currentUser: os.userInfo().username,
    diskBytes: disk.total,
    diskFreeBytes: disk.free,
    diskUsedBytes: disk.used,
    diskUsedPercent: disk.percent,
    gpu: await cachedGpu(),
    hostname: os.hostname(),
    loadAverage: os.loadavg(),
    memoryFreeBytes: freeMemory,
    memoryUsedBytes: usedMemory,
    memoryUsedPercent: Math.round((usedMemory / totalMemory) * 1000) / 10,
    os: `${os.type()} ${os.release()}`,
    privateIp: privateIp(),
    publicIp: await publicIp(),
    ramBytes: totalMemory,
    runningPorts: await listPorts(),
    sudoCapability: await hasPasswordlessSudo(),
    uptimeSeconds: Math.floor(os.uptime()),
  };
}
