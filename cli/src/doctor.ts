import { access, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ElyoraClient } from "@elyora/sdk";
import { activeProfile } from "./config.js";

const execFileAsync = promisify(execFile);

export type DoctorCheck = {
  detail: string;
  name: string;
  status: "pass" | "warn" | "fail";
};

async function commandVersion(command: string, args = ["--version"]) {
  try {
    const result = await execFileAsync(command, args, { timeout: 5000 });
    return result.stdout.trim() || result.stderr.trim();
  } catch {
    return "";
  }
}

async function fileExists(file: string) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function runDoctor(projectRoot = "/root/apps/Elyora-AI") {
  const profile = await activeProfile();
  const client = new ElyoraClient({ apiKey: profile.apiKey, baseURL: profile.baseURL });
  const checks: DoctorCheck[] = [];

  checks.push({
    detail: profile.apiKey ? "API key found." : "Set ELYORA_API_KEY or run `elyora login --api-key ...`.",
    name: "API key",
    status: profile.apiKey ? "pass" : "fail",
  });

  const nodeVersion = await commandVersion("node");
  checks.push({
    detail: nodeVersion || "Node.js was not found.",
    name: "Node.js",
    status: nodeVersion ? "pass" : "fail",
  });

  const bunVersion = await commandVersion("bun", ["--version"]);
  checks.push({
    detail: bunVersion || "Bun is optional, but useful for Elyora development.",
    name: "Bun",
    status: bunVersion ? "pass" : "warn",
  });

  try {
    const models = await client.xrouter.models.list() as { data?: unknown[] };
    checks.push({ detail: `${models.data?.length || 0} models returned.`, name: "Default provider/model", status: "pass" });
  } catch (error) {
    checks.push({ detail: error instanceof Error ? error.message : "Model check failed.", name: "Default provider/model", status: "fail" });
  }

  try {
    await client.xrouter.chat.completions.stream({
      messages: [{ role: "user", content: "Reply with ok." }],
      model: profile.model,
      max_tokens: 8,
    });
    checks.push({ detail: "Streaming route responded.", name: "Streaming", status: "pass" });
  } catch (error) {
    checks.push({ detail: error instanceof Error ? error.message : "Streaming check failed.", name: "Streaming", status: "warn" });
  }

  try {
    await client.xrouter.embeddings.create({ input: "Elyora doctor check", model: profile.model });
    checks.push({ detail: "Embedding route responded.", name: "Embeddings", status: "pass" });
  } catch (error) {
    checks.push({ detail: error instanceof Error ? error.message : "Embedding check failed.", name: "Embeddings", status: "warn" });
  }

  try {
    await client.xrouter.images.generate({ prompt: "tiny test square", n: 1, size: "256x256", response_format: "url" });
    checks.push({ detail: "Image route responded.", name: "Images", status: "pass" });
  } catch (error) {
    checks.push({ detail: error instanceof Error ? error.message : "Image check failed.", name: "Images", status: "warn" });
  }

  const envPath = `${projectRoot}/.env.local`;
  if (await fileExists(envPath)) {
    const env = await readFile(envPath, "utf8");
    const required = ["DATABASE_URL", "BETTER_AUTH_SECRET"];
    const missing = required.filter((key) => !new RegExp(`^${key}=`, "m").test(env));
    checks.push({
      detail: missing.length ? `Missing: ${missing.join(", ")}` : ".env.local has required baseline keys.",
      name: ".env.local",
      status: missing.length ? "warn" : "pass",
    });
  } else {
    checks.push({ detail: `${envPath} does not exist.`, name: ".env.local", status: "warn" });
  }

  for (const [name, file] of Object.entries({
    claude: `${process.env.HOME}/.claude/settings.json`,
    codex: `${process.env.HOME}/.codex/config.toml`,
    opencode: `${process.env.HOME}/.config/opencode/opencode.json`,
    qwen: `${process.env.HOME}/.qwen/settings.json`,
  })) {
    checks.push({
      detail: await fileExists(file) ? file : "Config file not found.",
      name: `${name} config`,
      status: (await fileExists(file)) ? "pass" : "warn",
    });
  }

  return checks;
}
