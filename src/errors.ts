import type { ErrorDetail } from './types.js';

/** Datos de una respuesta de error de la API, ya leídos. */
export interface TikkedoErrorInit {
  status?: number;
  /** Código estable de la API (`VALIDATION_ERROR`, `NUMBER_IN_USE`…). Es lo que se debe comparar en código. */
  code?: string;
  details?: ErrorDetail[];
  requestId?: string;
  headers?: Headers;
  cause?: unknown;
}

/**
 * Base de todos los errores del SDK. `message` viene de la API y puede cambiar:
 * para decidir en código, usa `code` y `status`.
 */
export class TikkedoError extends Error {
  readonly status: number | undefined;
  readonly code: string | undefined;
  /** Solo en `VALIDATION_ERROR`: un elemento por campo inválido (`field` con la ruta, p. ej. `items.0.quantity`). */
  readonly details: ErrorDetail[];
  /** Identificador de la petición (cabecera `X-Request-Id`, o `requestId` del cuerpo si falta); inclúyelo al escribir a soporte. */
  readonly requestId: string | undefined;
  readonly headers: Headers | undefined;

  constructor(message: string, init: TikkedoErrorInit = {}) {
    super(message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = new.target.name;
    this.status = init.status;
    this.code = init.code;
    this.details = init.details ?? [];
    this.requestId = init.requestId;
    this.headers = init.headers;
  }
}

/** 422: `VALIDATION_ERROR`, `SIMULATION_NOT_ALLOWED`, `INVALID_IDEMPOTENCY_KEY`, `ISSUER_REQUIRED`, `UNKNOWN_ISSUER`, `INVALID_CURSOR`, `VOID_DEADLINE_PASSED`, `HTTPS_REQUIRED`. */
export class ValidationError extends TikkedoError {}
/** 401 `UNAUTHORIZED`: falta la llave o no es válida. */
export class AuthenticationError extends TikkedoError {}
/** 403, p. ej. `PRODUCTION_NOT_ENABLED` al emitir con una llave `tk_live_`. */
export class PermissionError extends TikkedoError {}
/** 404 `NOT_FOUND` o `NOT_AVAILABLE` (el archivo aún no existe). */
export class NotFoundError extends TikkedoError {}
/** 409: `IDEMPOTENCY_KEY_REUSED`, `NUMBER_IN_USE`, `VOID_IN_PROGRESS`, `ALREADY_VOIDED`, `NOT_VOIDABLE`, `VOID_ALREADY_SENT`, `NO_PENDING_VOID`. */
export class ConflictError extends TikkedoError {}

/** 429 `RATE_LIMITED`. El SDK ya reintenta solo; este error llega cuando se agotan los reintentos. */
export class RateLimitError extends TikkedoError {
  /** Segundos que pidió esperar la API en `Retry-After`; `undefined` si no vino la cabecera. */
  readonly retryAfter: number | undefined;

  constructor(message: string, init: TikkedoErrorInit & { retryAfter?: number } = {}) {
    super(message, init);
    this.retryAfter = init.retryAfter;
  }
}

/** 5xx: error de Tikkedo (`INTERNAL_ERROR`, `PDF_UNAVAILABLE`). Se reintenta solo cuando es seguro. */
export class ApiError extends TikkedoError {}

/** No hubo respuesta HTTP: corte de red, DNS o `timeoutMs` agotado. `cause` trae el error original. */
export class ConnectionError extends TikkedoError {}

/** La firma de un webhook no es válida, está vencida o falta la cabecera. */
export class WebhookSignatureError extends TikkedoError {}
