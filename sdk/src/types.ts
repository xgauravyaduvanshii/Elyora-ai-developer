export type FetchLike = typeof fetch;

export type ElyoraClientOptions = {
  apiKey?: string;
  baseURL?: string;
  fetch?: FetchLike;
  headers?: Record<string, string>;
};

export type RequestOptions = {
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
};

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | Array<{ type?: string; text?: string; [key: string]: unknown }>;
};

export type ChatCompletionCreateParams = {
  messages: ChatMessage[];
  model?: string;
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  [key: string]: unknown;
};

export type ChatCompletion = {
  choices: Array<{
    finish_reason?: string | null;
    index: number;
    message: { content: string; role: string };
  }>;
  created?: number;
  id?: string;
  model?: string;
  object?: string;
  usage?: Record<string, number>;
};

export type ChatStreamOptions = RequestOptions & {
  onToken?: (token: string, event: unknown) => void;
};

export type ChatStreamResult = {
  metadata: {
    chunks: number;
    model?: string;
    retries?: number;
    usedFallback?: boolean;
  };
  response?: Response;
  text: string;
};

export type EmbeddingCreateParams = {
  dimensions?: number;
  input: string | string[];
  model?: string;
};

export type ImageGenerateParams = {
  model?: string;
  n?: number;
  prompt: string;
  response_format?: "url" | "b64_json";
  size?: string;
};

export type VideoGenerateParams = {
  model?: string;
  prompt: string;
  [key: string]: unknown;
};

export type BuilderProjectCreateParams = {
  description?: string;
  git_url?: string;
  name: string;
  provider_id?: string;
  starter_mode?: string;
  template?: string;
  zip_file?: Blob;
  zip_name?: string;
};

export type BuilderTerminalParams = {
  args?: string[];
  command: string;
  cwd?: string;
  env?: Record<string, string>;
  timeout_ms?: number;
};

export type BuilderTerminalEvent = {
  type?: string;
  message?: string;
  stdout?: string;
  stderr?: string;
  [key: string]: unknown;
};

export type Page<T> = {
  data: T[];
  hasMore: boolean;
  nextCursor?: string;
};
