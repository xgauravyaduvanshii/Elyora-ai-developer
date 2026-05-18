import { readNDJSONStream, readOpenAICompatibleStream } from "./streaming.js";
import { ElyoraTransport } from "./transport.js";
import type {
  BuilderProjectCreateParams,
  BuilderTerminalParams,
  ChatCompletion,
  ChatCompletionCreateParams,
  ChatStreamOptions,
  EmbeddingCreateParams,
  ElyoraClientOptions,
  ImageGenerateParams,
  Page,
  RequestOptions,
  VideoGenerateParams,
} from "./types.js";

const RESOURCES = [
  "providers",
  "custom-providers",
  "oauth",
  "free-tier-accounts",
  "models",
  "combos",
  "usage",
  "quota",
  "proxies",
  "media",
  "skills",
  "settings",
] as const;

type ResourceName = (typeof RESOURCES)[number];

function resourcePath(resource: ResourceName) {
  return `/xrouter/${resource}`;
}

function createResourceClient(transport: ElyoraTransport, resource: ResourceName) {
  const path = resourcePath(resource);
  return {
    create: <T = unknown>(body: unknown, options?: RequestOptions) =>
      transport.request<{ data: T; success: boolean }>("POST", path, body, options),
    delete: (id: string, options?: RequestOptions) =>
      transport.request<{ success: boolean }>("DELETE", `${path}/${encodeURIComponent(id)}`, undefined, options),
    get: <T = unknown>(id: string, options?: RequestOptions) =>
      transport.request<{ data: T; success: boolean }>("GET", `${path}/${encodeURIComponent(id)}`, undefined, options),
    list: <T = unknown>(options?: RequestOptions) =>
      transport.request<{ data: T[]; success: boolean }>("GET", path, undefined, options),
    listPage: async <T = unknown>(options?: RequestOptions): Promise<Page<T>> => {
      const result = await transport.request<{ data: T[]; success: boolean }>("GET", path, undefined, options);
      return { data: result.data || [], hasMore: false };
    },
    test: <T = unknown>(id: string, body: Record<string, unknown> = {}, options?: RequestOptions) =>
      transport.request<{ data: T; success: boolean }>("POST", `${path}/${encodeURIComponent(id)}`, { action: "test", ...body }, options),
    update: <T = unknown>(id: string, body: unknown, options?: RequestOptions) =>
      transport.request<{ data: T; success: boolean }>("PATCH", `${path}/${encodeURIComponent(id)}`, body, options),
  };
}

export class ElyoraClient {
  readonly transport: ElyoraTransport;
  readonly xrouter;
  readonly builder;

  constructor(options: ElyoraClientOptions = {}) {
    this.transport = new ElyoraTransport(options);

    const resources = Object.fromEntries(
      RESOURCES.map((resource) => [resource, createResourceClient(this.transport, resource)]),
    ) as Record<ResourceName, ReturnType<typeof createResourceClient>>;

    this.xrouter = {
      ...resources,
      chat: {
        completions: {
          create: (params: ChatCompletionCreateParams, options?: RequestOptions) =>
            this.transport.request<ChatCompletion>("POST", "/xrouter/v1/chat/completions", params, options),
          stream: async (params: Omit<ChatCompletionCreateParams, "stream">, options?: ChatStreamOptions) => {
            const response = await this.transport.raw(
              "POST",
              "/xrouter/v1/chat/completions",
              { ...params, stream: true },
              options,
            );
            return readOpenAICompatibleStream(response, options);
          },
        },
      },
      embeddings: {
        create: (params: EmbeddingCreateParams, options?: RequestOptions) =>
          this.transport.request("POST", "/xrouter/v1/embeddings", params, options),
      },
      images: {
        generate: (params: ImageGenerateParams, options?: RequestOptions) =>
          this.transport.request("POST", "/xrouter/v1/images/generations", params, options),
      },
      models: {
        list: (options?: RequestOptions) => this.transport.request("GET", "/xrouter/v1/models", undefined, options),
      },
      videos: {
        generate: (params: VideoGenerateParams, options?: RequestOptions) =>
          this.transport.request("POST", "/xrouter/v1/videos/generations", params, options),
      },
      audio: {
        speech: {
          create: () => Promise.reject(new Error("Text-to-speech is not implemented by the Elyora API yet.")),
        },
        transcriptions: {
          create: () => Promise.reject(new Error("Speech-to-text is not implemented by the Elyora API yet.")),
        },
      },
      web: {
        fetch: () => Promise.reject(new Error("Web fetch is not implemented by the Elyora API yet.")),
        search: () => Promise.reject(new Error("Web search is not implemented by the Elyora API yet.")),
      },
    };

    this.builder = {
      projects: {
        create: (params: BuilderProjectCreateParams, options?: RequestOptions) => {
          if (params.zip_file) {
            const form = new FormData();
            form.set("name", params.name);
            form.set("description", params.description || "");
            form.set("provider_id", params.provider_id || "");
            form.set("starter_mode", params.starter_mode || "blank");
            form.set("template", params.template || "");
            form.set("git_url", params.git_url || "");
            form.set("zip_file", params.zip_file, params.zip_name || "workspace.zip");
            return this.transport.request("POST", "/builder/projects", form, options);
          }
          return this.transport.request("POST", "/builder/projects", params, options);
        },
        delete: (projectId: string, options?: RequestOptions) =>
          this.transport.request("DELETE", `/builder/projects/${encodeURIComponent(projectId)}`, undefined, options),
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}`, undefined, options),
        list: (query = "", options?: RequestOptions) =>
          this.transport.request("GET", "/builder/projects", undefined, {
            ...options,
            query: { ...options?.query, q: query },
          }),
        update: (projectId: string, body: unknown, options?: RequestOptions) =>
          this.transport.request("PATCH", `/builder/projects/${encodeURIComponent(projectId)}`, body, options),
      },
      files: {
        create: (projectId: string, path: string, content = "", entryType: "file" | "folder" = "file", options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/file`, {
            action: "create",
            content,
            entry_type: entryType,
            path,
          }, options),
        delete: (projectId: string, path: string, options?: RequestOptions) =>
          this.transport.request("DELETE", `/builder/projects/${encodeURIComponent(projectId)}/file`, undefined, {
            ...options,
            query: { ...options?.query, path },
          }),
        read: (projectId: string, path: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/file`, undefined, {
            ...options,
            query: { ...options?.query, path },
          }),
        rename: (projectId: string, path: string, nextPath: string, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/file`, {
            action: "rename",
            next_path: nextPath,
            path,
          }, options),
        write: (projectId: string, path: string, content: string, options?: RequestOptions) =>
          this.transport.request("PUT", `/builder/projects/${encodeURIComponent(projectId)}/file`, { content, path }, options),
      },
      tree: {
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/tree`, undefined, options),
      },
      runtime: {
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/runtime`, undefined, options),
        start: (projectId: string, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/runtime`, {}, options),
      },
      terminal: {
        run: (projectId: string, params: BuilderTerminalParams, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/terminal`, params, options),
        stream: async (projectId: string, params: BuilderTerminalParams, options?: RequestOptions) => {
          const response = await this.transport.raw(
            "POST",
            `/builder/projects/${encodeURIComponent(projectId)}/terminal`,
            { ...params, format: "ndjson" },
            { ...options, query: { ...options?.query, format: "ndjson" } },
          );
          return readNDJSONStream(response);
        },
      },
      env: {
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/env`, undefined, options),
        update: (projectId: string, body: unknown, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/env`, body, options),
      },
      github: {
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/github`, undefined, options),
        push: (projectId: string, body: unknown = {}, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/github/push`, body, options),
        select: (projectId: string, body: unknown, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/github/select`, body, options),
      },
      integrations: {
        get: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/integrations`, undefined, options),
        update: (projectId: string, body: unknown, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/integrations`, body, options),
      },
      media: {
        list: (projectId: string, kind: "image" | "audio" | "video", options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/media/${kind}`, undefined, options),
      },
      publish: {
        create: (projectId: string, body: unknown = {}, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/publish`, body, options),
      },
      snapshots: {
        export: (projectId: string, options?: RequestOptions) =>
          this.transport.request("GET", `/builder/projects/${encodeURIComponent(projectId)}/snapshot`, undefined, options),
        replace: (projectId: string, files: Array<{ path: string; content: string }>, options?: RequestOptions) =>
          this.transport.request("POST", `/builder/projects/${encodeURIComponent(projectId)}/workspace-snapshot`, { files }, options),
      },
    };
  }
}
