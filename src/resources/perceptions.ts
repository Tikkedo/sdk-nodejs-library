import { request, type CoreConfig } from '../core.js';
import { PageList } from '../pagination.js';
import type { Page, PdfFormat, Perception, PerceptionCreateParams, PerceptionListParams, PerceptionVoidParams } from '../types.js';
import { createHeaders, enc, type CreateOptions } from './documents.js';

/** Comprobantes de percepción (40): `/v1/perceptions`. */
export class Perceptions {
  constructor(private readonly config: CoreConfig) {}

  /**
   * Emite un comprobante de percepción. Los montos los calcula la API. Responde en estado final (201) o `pending` (202);
   * ambos significan que el comprobante ya existe y tiene número.
   */
  create(body: PerceptionCreateParams, options: CreateOptions = {}): Promise<Perception> {
    return request(this.config, {
      method: 'POST',
      path: '/v1/perceptions',
      body,
      headers: createHeaders(options),
      retryable: true,
      responseType: 'json',
    });
  }

  retrieve(id: string): Promise<Perception> {
    return request(this.config, { method: 'GET', path: `/v1/perceptions/${enc(id)}`, retryable: true, responseType: 'json' });
  }

  /** Listado del más reciente al más antiguo. `await` da una página; `for await` recorre todas. */
  list(params: PerceptionListParams = {}): PageList<Perception> {
    const { startingAfter, ...filters } = params;
    return new PageList(
      (cursor) =>
        request<Page<Perception>>(this.config, {
          method: 'GET',
          path: '/v1/perceptions',
          query: { ...filters, startingAfter: cursor },
          retryable: true,
          responseType: 'json',
        }),
      startingAfter,
    );
  }

  /**
   * Pide la reversión ante SUNAT (resumen de reversiones). Responde 202 con `void.status` `requested`; el resultado
   * llega con `document.voided` o `document.void_rejected`.
   * No se reintenta ante cortes de red: un segundo pedido respondería `409 VOID_IN_PROGRESS`.
   */
  void(id: string, body: PerceptionVoidParams): Promise<Perception> {
    return request(this.config, {
      method: 'POST',
      path: `/v1/perceptions/${enc(id)}/void`,
      body: { reason: body.reason },
      retryable: false,
      responseType: 'json',
    });
  }

  /**
   * Cancela un pedido de reversión que aún no se envió a SUNAT (`void.status` `requested`): devuelve el comprobante con `void` en `null`.
   * Si ya se envió, `ConflictError` con `code` `VOID_ALREADY_SENT`; si no hay ninguno por enviar, `NO_PENDING_VOID`.
   * No se reintenta ante cortes de red: si el primer pedido llegó, el segundo respondería `NO_PENDING_VOID`.
   */
  cancelVoid(id: string): Promise<Perception> {
    return request(this.config, { method: 'POST', path: `/v1/perceptions/${enc(id)}/void/cancel`, retryable: false, responseType: 'json' });
  }

  /** XML firmado, como texto. */
  xml(id: string): Promise<string> {
    return request(this.config, { method: 'GET', path: `/v1/perceptions/${enc(id)}/xml`, retryable: true, responseType: 'text' });
  }

  /** CDR de SUNAT: un ZIP, por eso se devuelve como `Buffer`. */
  cdr(id: string): Promise<Buffer> {
    return request(this.config, { method: 'GET', path: `/v1/perceptions/${enc(id)}/cdr`, retryable: true, responseType: 'buffer' });
  }

  /** PDF en `a4` o `ticket`. Sin `format`, el formato por defecto de la marca del RUC emisor. */
  pdf(id: string, options: { format?: PdfFormat } = {}): Promise<Buffer> {
    return request(this.config, {
      method: 'GET',
      path: `/v1/perceptions/${enc(id)}/pdf`,
      query: { format: options.format },
      retryable: true,
      responseType: 'buffer',
    });
  }
}
