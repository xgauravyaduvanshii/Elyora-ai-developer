#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { ElyoraClient } from "@elyora/sdk";
import { activeProfile, backupConfig, configPath, previewConfigDiff, readConfig, restoreConfig, writeConfig } from "./config.js";
import { runDoctor } from "./doctor.js";
import { MODEL_PROFILES } from "./profiles.js";

type Args = {
  flags: Record<string, string | boolean>;
  positionals: string[];
};

function parseArgs(argv: string[]): Args {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("-")) {
      positionals.push(arg);
      continue;
    }
    const key = arg.replace(/^--?/, "");
    const next = argv[index + 1];
    if (next && !next.startsWith("-")) {
      flags[key] = next;
      index += 1;
    } else {
      flags[key] = true;
    }
  }
  return { flags, positionals };
}

function textFlag(args: Args, name: string) {
  const value = args.flags[name];
  return typeof value === "string" ? value : undefined;
}

async function client() {
  const profile = await activeProfile();
  return new ElyoraClient({ apiKey: profile.apiKey, baseURL: profile.baseURL });
}

function print(value: unknown) {
  if (typeof value === "string") console.log(value);
  else console.log(JSON.stringify(value, null, 2));
}

function help() {
  print(`Elyora CLI

Usage:
  elyora login --api-key <key> [--base-url http://localhost:3000/api]
  elyora models
  elyora chat [-m model] [--stream] "prompt"
  elyora image "prompt"
  elyora embed "text"
  elyora usage
  elyora builder create|list|tree|read|write|run|terminal|runtime|preview|push|export
  elyora config backup|restore|diff|profile
  elyora profiles
  elyora doctor
  elyora mitm install|start|cert|dns|status`);
}

async function login(args: Args) {
  const apiKey = textFlag(args, "api-key") || textFlag(args, "key");
  const baseURL = textFlag(args, "base-url") || "http://localhost:3000/api";
  if (!apiKey) throw new Error("Pass --api-key <key>.");
  const test = new ElyoraClient({ apiKey, baseURL });
  await test.xrouter.models.list();
  const config = await readConfig();
  const profileName = textFlag(args, "profile") || config.activeProfile || "default";
  config.activeProfile = profileName;
  config.profiles[profileName] = { ...config.profiles[profileName], apiKey, baseURL };
  await writeConfig(config);
  print(`Logged in to ${baseURL} as profile "${profileName}".`);
}

async function chat(args: Args) {
  const prompt = args.positionals.join(" ");
  if (!prompt) throw new Error("Pass a chat prompt.");
  const profile = await activeProfile();
  const model = textFlag(args, "m") || textFlag(args, "model") || profile.model;
  const sdk = await client();
  const messages = [{ role: "user" as const, content: prompt }];
  if (args.flags.stream) {
    const result = await sdk.xrouter.chat.completions.stream({ messages, model }, {
      onToken: (token) => process.stdout.write(token),
    });
    if (!result.text.endsWith("\n")) process.stdout.write("\n");
    return;
  }
  const result = await sdk.xrouter.chat.completions.create({ messages, model });
  print(result.choices?.[0]?.message?.content || "");
}

async function builder(command: string | undefined, args: Args) {
  const sdk = await client();
  const projectId = textFlag(args, "project") || textFlag(args, "project-id") || args.positionals[0];
  switch (command) {
    case "create":
      print(await sdk.builder.projects.create({
        description: textFlag(args, "description"),
        git_url: textFlag(args, "git-url"),
        name: textFlag(args, "name") || args.positionals.join(" ") || "Elyora Project",
        provider_id: textFlag(args, "provider"),
        starter_mode: textFlag(args, "starter-mode") || "blank",
        template: textFlag(args, "template"),
      }));
      return;
    case "list":
      print(await sdk.builder.projects.list(textFlag(args, "q") || ""));
      return;
    case "tree":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.tree.get(projectId));
      return;
    case "read":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.files.read(projectId, textFlag(args, "path") || args.positionals[1] || ""));
      return;
    case "write":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.files.write(
        projectId,
        textFlag(args, "path") || args.positionals[1] || "",
        textFlag(args, "content") || (textFlag(args, "file") ? await readFile(textFlag(args, "file")!, "utf8") : ""),
      ));
      return;
    case "run":
    case "terminal":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.terminal.run(projectId, {
        args: [],
        command: textFlag(args, "cmd") || args.positionals.slice(1).join(" "),
        cwd: textFlag(args, "cwd"),
      }));
      return;
    case "runtime":
    case "preview":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.runtime.start(projectId));
      return;
    case "push":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.github.push(projectId, {}));
      return;
    case "export":
      if (!projectId) throw new Error("Pass --project <id>.");
      print(await sdk.builder.snapshots.export(projectId));
      return;
    default:
      throw new Error("Unknown builder command.");
  }
}

async function configCommand(command: string | undefined, args: Args) {
  switch (command) {
    case "backup":
      print(await backupConfig());
      return;
    case "restore": {
      const file = textFlag(args, "file") || args.positionals[0];
      if (!file) throw new Error("Pass --file <backup>.");
      await restoreConfig(file);
      print(`Restored ${configPath()}.`);
      return;
    }
    case "diff": {
      const config = await readConfig();
      print(await previewConfigDiff(config));
      return;
    }
    case "profile": {
      const config = await readConfig();
      const name = textFlag(args, "name") || args.positionals[0];
      if (!name) {
        print({ activeProfile: config.activeProfile, profiles: Object.keys(config.profiles) });
        return;
      }
      config.activeProfile = name;
      config.profiles[name] = config.profiles[name] || { baseURL: "http://localhost:3000/api" };
      await writeConfig(config);
      print(`Active profile: ${name}`);
      return;
    }
    default:
      throw new Error("Unknown config command.");
  }
}

async function mitm(command: string | undefined) {
  const messages: Record<string, string> = {
    install: "MITM runtime installer is scaffolded, but no packaged runtime is available yet.",
    start: "MITM runtime cannot start until `elyora mitm install` has a packaged runtime.",
    cert: "Certificate trust flow is scaffolded. Install a runtime first.",
    dns: "DNS enable flow is scaffolded. Install a runtime first.",
    status: "MITM runtime is not installed.",
  };
  print(messages[command || "status"] || "Unknown MITM command.");
}

async function main() {
  const [command, subcommand, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (!command || command === "--help" || command === "-h") return help();
  if (command === "login") return login(parseArgs(process.argv.slice(3)));
  if (command === "models") return print(await (await client()).xrouter.models.list());
  if (command === "chat") return chat(parseArgs(process.argv.slice(3)));
  if (command === "image") return print(await (await client()).xrouter.images.generate({ prompt: parseArgs(process.argv.slice(3)).positionals.join(" ") }));
  if (command === "embed") return print(await (await client()).xrouter.embeddings.create({ input: parseArgs(process.argv.slice(3)).positionals.join(" ") }));
  if (command === "usage") return print(await (await client()).xrouter.usage.list());
  if (command === "builder") return builder(subcommand, parseArgs(rest));
  if (command === "config") return configCommand(subcommand, parseArgs(rest));
  if (command === "profiles") return print(MODEL_PROFILES);
  if (command === "doctor") return print(await runDoctor(textFlag(parseArgs(process.argv.slice(3)), "project-root") || "/root/apps/Elyora-AI"));
  if (command === "mitm") return mitm(subcommand);
  help();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
