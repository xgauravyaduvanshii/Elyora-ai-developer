import type { BuilderTerminalEvent, ChatStreamOptions, ChatStreamResult } from "./types.js";

const decoder = new TextDecoder();

function tokenFromSSEPayload(payload: string) {
  if (payload === "[DONE]") return "";
  try {
    const parsed = JSON.parse(payload);
    return String(parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? "");
  } catch {
    return "";
  }
}

export async function readOpenAICompatibleStream(
  response: Response,
  options: ChatStreamOptions = {},
): Promise<ChatStreamResult> {
  if (!response.body) return { metadata: { chunks: 0 }, response, text: "" };
  const reader = response.body.getReader();
  let buffer = "";
  let chunks = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\n\n/);
    buffer = events.pop() || "";
    for (const event of events) {
      const payload = event
        .split(/\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n");
      if (!payload || payload === "[DONE]") continue;
      const token = tokenFromSSEPayload(payload);
      if (token) {
        chunks += 1;
        text += token;
        options.onToken?.(token, payload);
      }
    }
  }

  return { metadata: { chunks }, response, text };
}

export async function* readNDJSONStream(response: Response): AsyncIterable<BuilderTerminalEvent> {
  if (!response.body) return;
  const reader = response.body.getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed) yield JSON.parse(trimmed) as BuilderTerminalEvent;
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer.trim()) as BuilderTerminalEvent;
}
