import { request, type CoreConfig } from '../core.js';
import { PageList } from '../pagination.js';
import type { Despatch, DespatchCreateParams, DespatchListParams, Page } from '../types.js';
import { createHeaders, enc, type CreateOptions } from './documents.js';

/** Guías de remisión remitente (09) y transportista (31): `/v1/despatches`. */
export class Despatches {
  constructor(private readonly config: CoreConfig) {}

  /**
   * Emite una guía. En sandbox no se envía a SUNAT y termina en `validated` (o `invalid`);
   * en producción queda en `awaiting_ticket` hasta que SUNAT responde.
   */
  create(body: DespatchCreateParams, options: CreateOptions = {}): Promise<Despatch> {
    return request(this.config, {
      method: 'POST',
      path: '/v1/despatches',
      body,
      headers: createHeaders(options),
      retryable: true,
      responseType: 'json',
    });
  }

  retrieve(id: string): Promise<Despatch> {
    return request(this.config, { method: 'GET', path: `/v1/despatches/${enc(id)}`, retryable: true, responseType: 'json' });
  }

  /** Listado de la más reciente a la más antigua. `await` da una página; `for await` recorre todas. */
  list(params: DespatchListParams = {}): PageList<Despatch> {
    const { startingAfter, ...filters } = params;
    return new PageList(
      (cursor) =>
        request<Page<Despatch>>(this.config, {
          method: 'GET',
          path: '/v1/despatches',
          query: { ...filters, startingAfter: cursor },
          retryable: true,
          responseType: 'json',
        }),
      startingAfter,
    );
  }

  /** XML firmado, como texto. */
  xml(id: string): Promise<string> {
    return request(this.config, { method: 'GET', path: `/v1/despatches/${enc(id)}/xml`, retryable: true, responseType: 'text' });
  }

  /** CDR en ZIP. Solo existe en producción; en sandbox la API responde `404 NOT_AVAILABLE`. */
  cdr(id: string): Promise<Buffer> {
    return request(this.config, { method: 'GET', path: `/v1/despatches/${enc(id)}/cdr`, retryable: true, responseType: 'buffer' });
  }

  /** PDF, solo en formato A4. */
  pdf(id: string): Promise<Buffer> {
    return request(this.config, { method: 'GET', path: `/v1/despatches/${enc(id)}/pdf`, retryable: true, responseType: 'buffer' });
  }
}
