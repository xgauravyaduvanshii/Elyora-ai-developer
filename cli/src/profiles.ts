export const MODEL_PROFILES: Record<string, { description: string; modelHints: string[] }> = {
  fast: {
    description: "Low-latency everyday chat and edits.",
    modelHints: ["openai/gpt-4o-mini", "google/gemini-flash", "anthropic/claude-haiku"],
  },
  coding: {
    description: "Code generation, refactors, and repository work.",
    modelHints: ["openai/gpt-5-codex", "anthropic/claude-sonnet", "qwen/qwen3-coder"],
  },
  reasoning: {
    description: "Hard multi-step reasoning.",
    modelHints: ["openai/gpt-5", "anthropic/claude-opus", "google/gemini-pro"],
  },
  "cheap/free": {
    description: "Budget-friendly or free-tier routing.",
    modelHints: ["openrouter/free", "qwen/free", "deepseek/deepseek-chat"],
  },
  vision: {
    description: "Image understanding and multimodal prompts.",
    modelHints: ["openai/gpt-4o", "google/gemini-pro-vision", "anthropic/claude-sonnet"],
  },
  fallback: {
    description: "Combo profile for resilient routing.",
    modelHints: ["coding", "fast", "cheap/free"],
  },
};
