#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import pty from "node-pty";
import { readConfig, writeConfig, configPath } from "./config.js";
import { connectAgent, registerMachine } from "./agent.js";
import { collectMetadata, hasPasswordlessSudo, listPorts } from "./metadata.js";
import {
  downloadFile,
  fileDelete,
  fileList,
  fileMkdir,
  fileMove,
  fileRead,
  fileWrite,
  killPort,
  runCommand,
  uploadFile,
} from "./operations.js";

const execFileAsync = promisify(execFile);

type Args = { flags: Record<string, string | boolean>; positionals: string[] };

function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("-")) {
      positionals.push(arg);
      continue;
    }
    const key = arg.replace(/^--?/, "");
    const next = argv[i + 1];
    if (next && !next.startsWith("-")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { flags, positionals };
}

const text = (args: Args, name: string) => typeof args.flags[name] === "string" ? args.flags[name] as string : undefined;
const json = (value: unknown) => console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));

function runInherited(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

function help() {
  console.log(`Elyora VPS CLI

Usage:
  elyora-vps init --server <url> --api-key <key> [--name name]
  elyora-vps connect
  elyora-vps status
  elyora-vps exec "ls -la" [--cwd /path] [--timeout 30000] [--sudo]
  elyora-vps files list|read|write|append|delete|move|mkdir|upload|download ...
  elyora-vps ports list|kill <port>
  elyora-vps sudo setup|test
  elyora-vps service install|start|stop|status|logs`);
}

async function service(command?: string) {
  const nodePath = process.execPath;
  const cliPath = process.argv[1];
  const unit = `[Unit]
Description=Elyora VPS Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=${nodePath} ${cliPath} connect
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
`;
  if (command === "install") {
    const tempUnit = join(tmpdir(), `elyora-vps-agent-${process.pid}.service`);
    await writeFile(tempUnit, unit, { mode: 0o600 });
    await execFileAsync("sudo", ["cp", tempUnit, "/etc/systemd/system/elyora-vps-agent.service"]);
    await execFileAsync("sudo", ["systemctl", "daemon-reload"]);
    await execFileAsync("sudo", ["systemctl", "enable", "--now", "elyora-vps-agent.service"]);
    json("Installed and started elyora-vps-agent.service");
    return;
  }
  if (["start", "stop", "status"].includes(command || "")) {
    const args = command === "status" ? ["status", "elyora-vps-agent.service", "--no-pager"] : [command!, "elyora-vps-agent.service"];
    const result = await execFileAsync("sudo", ["systemctl", ...args]).catch((error) => error);
    process.stdout.write(result.stdout || result.message || "");
    process.stderr.write(result.stderr || "");
    return;
  }
  if (command === "logs") {
    await runInherited("journalctl", ["-u", "elyora-vps-agent.service", "-f"]);
    return;
  }
  throw new Error("Unknown service command.");
}

async function main() {
  const [command, subcommand, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (!command || command === "--help" || command === "-h") return help();
  if (command === "init") {
    const serverUrl = text(parseArgs(process.argv.slice(3)), "server");
    const apiKey = text(parseArgs(process.argv.slice(3)), "api-key");
    if (!serverUrl || !apiKey) throw new Error("Pass --server <url> --api-key <key>.");
    json(await registerMachine({ apiKey, name: text(parseArgs(process.argv.slice(3)), "name"), serverUrl }));
    return;
  }
  if (command === "connect") return connectAgent();
  if (command === "status") return json({ configPath: configPath(), config: await readConfig(), metadata: await collectMetadata() });
  if (command === "disconnect") {
    const config = await readConfig();
    await writeConfig({ ...config, sessionToken: undefined });
    json("Disconnected locally. Revoke the machine in Elyora-AI to block cloud access.");
    return;
  }
  if (command === "exec") {
    const config = await readConfig();
    const result = await runCommand({
      command: parseArgs(process.argv.slice(3)).positionals.join(" "),
      cwd: text(parseArgs(process.argv.slice(3)), "cwd"),
      sudo: Boolean(parseArgs(process.argv.slice(3)).flags.sudo),
      timeoutMs: Number(text(parseArgs(process.argv.slice(3)), "timeout") || 0) || undefined,
    }, config.capabilities, (event) => {
      const chunk = (event as { chunk?: string }).chunk;
      if (chunk) process.stdout.write(chunk);
    });
    if (result.stderr) process.stderr.write(result.stderr);
    process.exitCode = result.code || 0;
    return;
  }
  if (command === "shell") {
    const shell = process.env.SHELL || "bash";
    const terminal = pty.spawn(shell, [], {
      cols: process.stdout.columns || 80,
      cwd: process.cwd(),
      env: process.env as Record<string, string>,
      name: "xterm-256color",
      rows: process.stdout.rows || 24,
    });
    const wasRaw = process.stdin.isRaw;
    process.stdin.setRawMode?.(true);
    process.stdin.resume();
    terminal.onData((data) => process.stdout.write(data));
    process.stdin.on("data", (data) => terminal.write(data.toString()));
    process.stdout.on("resize", () => terminal.resize(process.stdout.columns || 80, process.stdout.rows || 24));
    await new Promise<void>((resolve) => terminal.onExit(() => resolve()));
    process.stdin.setRawMode?.(Boolean(wasRaw));
    return;
  }
  if (command === "files") {
    const config = await readConfig();
    const [target, second, third] = args.positionals;
    if (subcommand === "list") return json(await fileList(target || "."));
    if (subcommand === "read") return json(await fileRead(target || "."));
    if (subcommand === "write") return json(await fileWrite(target || "", second || "", config.capabilities));
    if (subcommand === "append") return json(await fileWrite(target || "", second || "", config.capabilities, true));
    if (subcommand === "delete") return json(await fileDelete(target || "", config.capabilities));
    if (subcommand === "move") return json(await fileMove(target || "", second || "", config.capabilities));
    if (subcommand === "mkdir") return json(await fileMkdir(target || "", config.capabilities));
    if (subcommand === "upload") return json(await uploadFile(target || "", second || "", config.capabilities));
    if (subcommand === "download") return json(await downloadFile(target || "", second || third || "."));
  }
  if (command === "ports") {
    if (subcommand === "list") return json(await listPorts());
    if (subcommand === "kill") return json(await killPort(Number(args.positionals[0]), (await readConfig()).capabilities));
    if (subcommand === "expose" || subcommand === "unexpose") return json({ port: Number(args.positionals[0]), status: "recorded_locally" });
  }
  if (command === "sudo") {
    if (subcommand === "test") return json({ passwordless: await hasPasswordlessSudo() });
    if (subcommand === "setup") {
      console.log("To enable remote sudo safely, configure passwordless sudo locally for the agent user, then set capabilities.sudo=true in ~/.elyora-vps/config.json.");
      console.log("Example: sudo visudo -f /etc/sudoers.d/elyora-vps-agent");
      return;
    }
  }
  if (command === "service") return service(subcommand);
  if (command === "logs") return service("logs");
  if (command === "update") return json("Update by pulling the package/source and running npm install && npm run build.");
  help();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
