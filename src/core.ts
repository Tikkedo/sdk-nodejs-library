import {
  ApiError,
  AuthenticationError,
  ConflictError,
  ConnectionError,
  NotFoundError,
  PermissionError,
  RateLimitError,
  TikkedoError,
  ValidationError,
  type TikkedoErrorInit,
} from './errors.js';
import type { ApiErrorBody } from './types.js';
import { VERSION } from './version.js';

/** Opciones del cliente HTTP, ya resueltas con sus valores por defecto. */
export interface CoreConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
  fetch: typeof fetch;
}

/** Descripción de una petición a la API. */
export interface RequestSpec {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  query?: Record<string, string | number | undefined> | undefined;
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * `true` si repetir la petición no puede duplicar nada en la API (GET, DELETE, o un POST con
   * Idempotency-Key). Solo entonces se reintentan los cortes de red y los 5xx. Los 429 se reintentan
   * siempre, porque la API los rechaza antes de procesar nada.
   */
  retryable: boolean;
  responseType: 'json' | 'text' | 'buffer' | 'none';
}

/** Espera máxima que el SDK acepta de un `Retry-After`; si la API pide más, se devuelve el 429. */
const MAX_RETRY_AFTER_MS = 60_000;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;

/**
 * Ejecuta la petición con reintentos. El cuerpo se serializa una sola vez y se reenvía byte a byte
 * igual en cada intento: la API compara el cuerpo tal cual para la idempotencia.
 */
export async function request<T>(config: CoreConfig, spec: RequestSpec): Promise<T> {
  const url = buildUrl(config.baseUrl, spec.path, spec.query);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    Accept: spec.responseType === 'json' || spec.responseType === 'none' ? 'application/json' : '*/*',
    'User-Agent': `tikkedo-node/${VERSION}`,
    ...spec.headers,
  };
  let body: string | undefined;
  if (spec.body !== undefined) {
    body = JSON.stringify(spec.body);
    headers['Content-Type'] = 'application/json';
  }

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetchWithTimeout(config, url, { method: spec.method, headers, body });
    } catch (error) {
      if (spec.retryable && attempt < config.maxRetries) {
        await sleep(backoffMs(attempt));
        continue;
      }
      throw error;
    }

    if (response.ok) return (await readBody(response, spec.responseType)) as T;

    const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
    const canRetry =
      attempt < config.maxRetries &&
      ((response.status === 429 && (retryAfterMs ?? 0) <= MAX_RETRY_AFTER_MS) ||
        (response.status >= 500 && spec.retryable));
    if (canRetry) {
      // Se descarta el cuerpo para liberar la conexión; sin await porque un cuerpo clonado (tee) no resuelve el cancel.
      void response.body?.cancel().catch(() => undefined);
      await sleep(retryAfterMs ?? backoffMs(attempt));
      continue;
    }
    throw await toError(response, retryAfterMs);
  }
}

function buildUrl(baseUrl: string, path: string, query: RequestSpec['query']): string {
  const url = new URL(baseUrl.replace(/\/+$/, '') + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function fetchWithTimeout(config: CoreConfig, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    return await config.fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    const message = controller.signal.aborted
      ? `La petición superó el tiempo de espera (${config.timeoutMs} ms)`
      : 'No se pudo conectar con la API de Tikkedo';
    throw new ConnectionError(message, { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

async function readBody(response: Response, type: RequestSpec['responseType']): Promise<unknown> {
  if (type === 'none' || response.status === 204) {
    void response.body?.cancel().catch(() => undefined);
    return undefined;
  }
  if (type === 'text') return response.text();
  if (type === 'buffer') return Buffer.from(await response.arrayBuffer());
  return response.json();
}

async function toError(response: Response, retryAfterMs: number | undefined): Promise<TikkedoError> {
  const text = await response.text().catch(() => '');
  let body: Partial<ApiErrorBody> = {};
  try {
    body = JSON.parse(text) as Partial<ApiErrorBody>;
  } catch {
    // Cuerpo no JSON (p. ej. un proxy): se conserva el estado HTTP y un mensaje genérico.
  }
  // La cabecera va en todas las respuestas; el cuerpo es respaldo por si un proxy la quita.
  const requestId = response.headers.get('x-request-id') ?? body.requestId ?? undefined;
  return errorFromResponse(response.status, body.message ?? `HTTP ${response.status}`, {
    code: body.error,
    details: body.details,
    headers: response.headers,
    ...(requestId ? { requestId } : {}),
    ...(retryAfterMs !== undefined ? { retryAfter: Math.ceil(retryAfterMs / 1000) } : {}),
  });
}

/** `Retry-After` en segundos o como fecha HTTP; devuelve milisegundos o `undefined` si no es legible. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** Backoff exponencial (0,5 s, 1 s, 2 s… hasta 8 s) con jitter de hasta -50 % para no sincronizar clientes. */
export function backoffMs(attempt: number): number {
  const base = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  return base * (0.5 + Math.random() * 0.5);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Construye la subclase que corresponde al estado HTTP. */
function errorFromResponse(status: number, message: string, init: TikkedoErrorInit & { retryAfter?: number }): TikkedoError {
  const full = { ...init, status };
  if (status === 401) return new AuthenticationError(message, full);
  if (status === 403) return new PermissionError(message, full);
  if (status === 404) return new NotFoundError(message, full);
  if (status === 409) return new ConflictError(message, full);
  if (status === 422) return new ValidationError(message, full);
  if (status === 429) return new RateLimitError(message, full);
  if (status >= 500) return new ApiError(message, full);
  return new TikkedoError(message, full);
}
