import crypto from "node:crypto";
import type { RelayEnvelope } from "./types.js";

export function randomToken(prefix = "") {
  return `${prefix}${crypto.randomBytes(24).toString("base64url")}`;
}

export function signPayload(secret: string, data: unknown) {
  return crypto.createHmac("sha256", secret).update(JSON.stringify(data)).digest("hex");
}

export function envelope(machineId: string, secret: string, type: string, payload: unknown): RelayEnvelope {
  const base = {
    machineId,
    nonce: crypto.randomBytes(16).toString("hex"),
    payload,
    timestamp: Date.now(),
    type,
  };
  return {
    ...base,
    signature: signPayload(secret, base),
  };
}

export function verifyEnvelope(secret: string, message: RelayEnvelope, maxAgeMs = 120_000) {
  const { signature, ...base } = message;
  if (Math.abs(Date.now() - Number(message.timestamp)) > maxAgeMs) return false;
  const expected = signPayload(secret, base);
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
