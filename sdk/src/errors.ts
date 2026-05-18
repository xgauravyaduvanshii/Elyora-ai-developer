export type ElyoraErrorOptions = {
  cause?: unknown;
  code?: string;
  details?: unknown;
  requestId?: string | null;
  status?: number;
};

export class ElyoraError extends Error {
  code?: string;
  details?: unknown;
  requestId?: string | null;
  status?: number;

  constructor(message: string, options: ElyoraErrorOptions = {}) {
    super(message);
    this.name = "ElyoraError";
    this.cause = options.cause;
    this.code = options.code;
    this.details = options.details;
    this.requestId = options.requestId;
    this.status = options.status;
  }
}

export class ElyoraAuthError extends ElyoraError {
  constructor(message = "Elyora authentication failed.", options: ElyoraErrorOptions = {}) {
    super(message, options);
    this.name = "ElyoraAuthError";
  }
}

export class ElyoraProviderError extends ElyoraError {
  constructor(message = "Elyora provider request failed.", options: ElyoraErrorOptions = {}) {
    super(message, options);
    this.name = "ElyoraProviderError";
  }
}

export class ElyoraInputError extends ElyoraError {
  constructor(message = "Invalid Elyora request.", options: ElyoraErrorOptions = {}) {
    super(message, options);
    this.name = "ElyoraInputError";
  }
}

export class ElyoraNotFoundError extends ElyoraError {
  constructor(message = "Elyora resource was not found.", options: ElyoraErrorOptions = {}) {
    super(message, options);
    this.name = "ElyoraNotFoundError";
  }
}

export function errorFromStatus(status: number, message: string, options: ElyoraErrorOptions = {}) {
  const errorOptions = { ...options, status };
  if (status === 401 || status === 403) return new ElyoraAuthError(message, errorOptions);
  if (status === 404) return new ElyoraNotFoundError(message, errorOptions);
  if (status === 400 || status === 422) return new ElyoraInputError(message, errorOptions);
  if (status === 429 || status >= 500) return new ElyoraProviderError(message, errorOptions);
  return new ElyoraError(message, errorOptions);
}
