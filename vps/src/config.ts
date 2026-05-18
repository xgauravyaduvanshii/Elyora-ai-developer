import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AgentConfig } from "./types.js";

const DEFAULT_CAPABILITIES = {
  allowCommandExecution: true,
  allowFileDelete: false,
  allowFileWrite: false,
  allowPortKill: false,
  sudo: false,
};

export function configDir() {
  return process.env.ELYORA_VPS_CONFIG_DIR || path.join(os.homedir(), ".elyora-vps");
}

export function configPath() {
  return path.join(configDir(), "config.json");
}

export function defaultConfig(): AgentConfig {
  return {
    capabilities: { ...DEFAULT_CAPABILITIES },
    version: 1,
  };
}

export async function ensureConfigDir() {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  await chmod(configDir(), 0o700).catch(() => undefined);
}

export async function readConfig(): Promise<AgentConfig> {
  try {
    const parsed = JSON.parse(await readFile(configPath(), "utf8")) as Partial<AgentConfig>;
    return {
      ...defaultConfig(),
      ...parsed,
      capabilities: { ...DEFAULT_CAPABILITIES, ...(parsed.capabilities || {}) },
      version: 1,
    };
  } catch {
    return defaultConfig();
  }
}

export async function writeConfig(config: AgentConfig) {
  await ensureConfigDir();
  await writeFile(configPath(), `${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await chmod(configPath(), 0o600).catch(() => undefined);
}

export function mask(value?: string) {
  if (!value) return "";
  return value.length <= 8 ? "****" : `${value.slice(0, 4)}****${value.slice(-4)}`;
}
