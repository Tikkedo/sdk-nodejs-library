import { randomUUID } from 'node:crypto';
import { request, type CoreConfig } from '../core.js';
import { PageList } from '../pagination.js';
import type { Document, DocumentCreateParams, DocumentDetail, DocumentListParams, DocumentVoidParams, Page, PdfFormat } from '../types.js';

/** Opciones de emisión comunes a todos los recursos que se emiten. */
export interface CreateOptions {
  /**
   * Llave de idempotencia (1 a 255 caracteres ASCII visibles). Usa un valor que identifique la venta
   * en tu sistema (p. ej. `pedido-1042`) para que un reintento tuyo, hecho más tarde, no emita dos veces.
   * Si no se envía, el SDK genera un UUID que protege solo los reintentos automáticos de esta llamada.
   */
  idempotencyKey?: string;
  /** `true` envía `Prefer: respond-async`: la API responde 202 apenas encola, sin esperar a SUNAT. */
  respondAsync?: boolean;
}

/** Cabeceras de emisión. La llave se fija aquí una sola vez y se reutiliza en cada reintento. */
export function createHeaders(options: CreateOptions): Record<string, string> {
  return {
    'Idempotency-Key': options.idempotencyKey ?? randomUUID(),
    ...(options.respondAsync ? { Prefer: 'respond-async' } : {}),
  };
}

/** Facturas, boletas y notas: `/v1/documents`. */
export class Documents {
  constructor(private readonly config: CoreConfig) {}

  /**
   * Emite un comprobante. Responde con el comprobante en estado final (201) o `pending` (202);
   * ambos significan que el comprobante ya existe y tiene número.
   */
  create(body: DocumentCreateParams, options: CreateOptions = {}): Promise<Document> {
    return request(this.config, {
      method: 'POST',
      path: '/v1/documents',
      body,
      headers: createHeaders(options),
      retryable: true,
      responseType: 'json',
    });
  }

  /** El comprobante con su estado actual y sus líneas (`items`). */
  retrieve(id: string): Promise<DocumentDetail> {
    return request(this.config, { method: 'GET', path: `/v1/documents/${enc(id)}`, retryable: true, responseType: 'json' });
  }

  /** Listado del más reciente al más antiguo. `await` da una página; `for await` recorre todas. */
  list(params: DocumentListParams = {}): PageList<Document> {
    const { startingAfter, ...filters } = params;
    return new PageList(
      (cursor) =>
        request<Page<Document>>(this.config, {
          method: 'GET',
          path: '/v1/documents',
          query: { ...filters, startingAfter: cursor },
          retryable: true,
          responseType: 'json',
        }),
      startingAfter,
    );
  }

  /**
   * Pide la baja ante SUNAT (comunicación de baja o resumen diario). Responde 202 con `void.status`
   * `requested`; el resultado llega con `document.voided` o `document.void_rejected`.
   * No se reintenta ante cortes de red: un segundo pedido respondería `409 VOID_IN_PROGRESS`.
   */
  void(id: string, body: DocumentVoidParams): Promise<Document> {
    return request(this.config, {
      method: 'POST',
      path: `/v1/documents/${enc(id)}/void`,
      body: { reason: body.reason },
      retryable: false,
      responseType: 'json',
    });
  }

  /** XML firmado (UBL 2.1), como texto. */
  xml(id: string): Promise<string> {
    return request(this.config, { method: 'GET', path: `/v1/documents/${enc(id)}/xml`, retryable: true, responseType: 'text' });
  }

  /** CDR de SUNAT: un ZIP, por eso se devuelve como `Buffer`. */
  cdr(id: string): Promise<Buffer> {
    return request(this.config, { method: 'GET', path: `/v1/documents/${enc(id)}/cdr`, retryable: true, responseType: 'buffer' });
  }

  /** PDF en `a4` (por defecto) o `ticket`. */
  pdf(id: string, options: { format?: PdfFormat } = {}): Promise<Buffer> {
    return request(this.config, {
      method: 'GET',
      path: `/v1/documents/${enc(id)}/pdf`,
      query: { format: options.format },
      retryable: true,
      responseType: 'buffer',
    });
  }
}

export const enc = encodeURIComponent;
