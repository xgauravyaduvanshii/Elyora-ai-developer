import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type ElyoraCliProfile = {
  apiKey?: string;
  baseURL?: string;
  model?: string;
};

export type ElyoraCliConfig = {
  activeProfile?: string;
  profiles: Record<string, ElyoraCliProfile>;
  version: 1;
};

const DEFAULT_CONFIG: ElyoraCliConfig = {
  activeProfile: "default",
  profiles: {
    default: {
      baseURL: "http://localhost:3000/api",
    },
  },
  version: 1,
};

export function configDir() {
  return process.env.ELYORA_CONFIG_DIR || path.join(os.homedir(), ".elyora");
}

export function configPath() {
  return path.join(configDir(), "config.json");
}

export async function readConfig(): Promise<ElyoraCliConfig> {
  try {
    const parsed = JSON.parse(await readFile(configPath(), "utf8")) as Partial<ElyoraCliConfig>;
    return {
      activeProfile: parsed.activeProfile || "default",
      profiles: { ...DEFAULT_CONFIG.profiles, ...(parsed.profiles || {}) },
      version: 1,
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

export async function backupConfig() {
  const source = configPath();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const target = path.join(configDir(), `config.${stamp}.bak.json`);
  await mkdir(configDir(), { recursive: true });
  try {
    await writeFile(target, await readFile(source, "utf8"), "utf8");
    return target;
  } catch {
    await writeFile(target, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
    return target;
  }
}

export async function writeConfig(config: ElyoraCliConfig) {
  await mkdir(configDir(), { recursive: true });
  await backupConfig();
  await writeFile(configPath(), `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export async function restoreConfig(backupFile: string) {
  await mkdir(configDir(), { recursive: true });
  await rename(backupFile, configPath());
}

export async function activeProfile() {
  const config = await readConfig();
  const name = config.activeProfile || "default";
  const profile = config.profiles[name] || {};
  return {
    apiKey: process.env.ELYORA_API_KEY || profile.apiKey,
    baseURL: process.env.ELYORA_BASE_URL || profile.baseURL || "http://localhost:3000/api",
    model: process.env.ELYORA_MODEL || profile.model,
    name,
  };
}

export function diffText(before: string, after: string) {
  const beforeLines = before.split(/\n/);
  const afterLines = after.split(/\n/);
  const max = Math.max(beforeLines.length, afterLines.length);
  const lines: string[] = [];
  for (let index = 0; index < max; index += 1) {
    if (beforeLines[index] === afterLines[index]) continue;
    if (beforeLines[index] !== undefined) lines.push(`- ${beforeLines[index]}`);
    if (afterLines[index] !== undefined) lines.push(`+ ${afterLines[index]}`);
  }
  return lines.join("\n") || "No changes.";
}

export async function previewConfigDiff(next: ElyoraCliConfig) {
  let before = "";
  try {
    before = await readFile(configPath(), "utf8");
  } catch {
    before = "";
  }
  return diffText(before, `${JSON.stringify(next, null, 2)}\n`);
}
