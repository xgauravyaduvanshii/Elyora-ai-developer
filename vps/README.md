# Elyora VPS Agent

`@elyora/vps` installs the `elyora-vps` CLI on an Ubuntu/Linux VPS and connects that machine to Elyora CloudInfra with a registered infra API key. The agent only accepts work from Elyora after registration, session-token authentication, signed relay messages, and ownership checks in the Elyora-AI backend.

## Install

From this workspace:

```bash
cd /root/apps/Elyora-ai-developer
npm install
npm run build --workspace @elyora/vps
npm link --workspace @elyora/vps
```

Or bootstrap on a VPS:

```bash
bash /root/apps/Elyora-ai-developer/vps/scripts/install-vps.sh
```

## Connect A VPS

Create an infra API key in Elyora-AI, then run:

```bash
elyora-vps init --server https://your-elyora-ai.example.com --api-key infra_xxx --name production-vps-1
elyora-vps connect
```

The config is written to `~/.elyora-vps/config.json`. The directory is created with `0700` permissions and the config file with `0600` permissions. Raw infra API keys are not stored, and sudo passwords are never stored.

## CLI Commands

```bash
elyora-vps status
elyora-vps exec "whoami"
elyora-vps shell
elyora-vps files list /root
elyora-vps files read /path/file.txt
elyora-vps files write /path/file.txt "content"
elyora-vps files append /path/file.txt "more"
elyora-vps files delete /path/file.txt
elyora-vps files move /old /new
elyora-vps files mkdir /path/new-dir
elyora-vps files upload ./local /remote/path
elyora-vps files download /remote/path ./local
elyora-vps ports list
elyora-vps ports kill 3000
elyora-vps sudo test
elyora-vps sudo setup
elyora-vps service install
elyora-vps service logs
```

Remote file writes/deletes, port kills, and sudo are disabled by default. Enable only the needed capability in `~/.elyora-vps/config.json` on the VPS that you own.

## Systemd

```bash
elyora-vps service install
elyora-vps service status
elyora-vps service logs
```

The service runs `elyora-vps connect`, restarts on failure, and reconnects to the relay automatically.

## Security Notes

- Only machines registered with a valid infra API key receive a machine ID and session token.
- Relay messages are signed with the session token and include a timestamp and nonce.
- Revoked machines are rejected by API and relay authentication.
- Sudo requires explicit local setup and `capabilities.sudo=true`.
- File write/delete and port kill require local capability flags.
- Large command output and file payloads are bounded by environment defaults.
