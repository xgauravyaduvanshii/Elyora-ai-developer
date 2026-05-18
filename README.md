# Elyora AI Developer Tools

This workspace contains first-party developer tooling for Elyora AI.

## Packages

- `sdk`: official TypeScript SDK package, `@elyora/sdk`
- `cli`: first-party CLI package, `@elyora/cli`, exposing `elyora` and `xrouter`
- `docker`: reserved for Docker assets
- `vps`: reserved for VPS deployment assets

## Commands

```bash
npm install
npm run build
npm run typecheck
node cli/dist/index.js --help
```

## CLI Quick Start

```bash
node cli/dist/index.js login --api-key xr_your_key --base-url http://localhost:3000/api
node cli/dist/index.js models
node cli/dist/index.js chat --stream "build me a dashboard"
node cli/dist/index.js builder list
node cli/dist/index.js doctor
```

The CLI also reads `ELYORA_API_KEY`, `ELYORA_BASE_URL`, and `ELYORA_MODEL`.
