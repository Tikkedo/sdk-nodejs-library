import { request, type CoreConfig } from '../core.js';
import type { WebhookEndpointCreateParams, WebhookEndpointList, WebhookEndpointWithSecret } from '../types.js';
import { enc } from './documents.js';

/** Endpoints que reciben los webhooks: `/v1/webhook-endpoints`. */
export class WebhookEndpoints {
  constructor(private readonly config: CoreConfig) {}

  /**
   * Crea un endpoint. Guarda el `secret` de la respuesta: la API no lo vuelve a mostrar.
   * No se reintenta ante cortes de red para no crear endpoints duplicados.
   */
  create(body: WebhookEndpointCreateParams): Promise<WebhookEndpointWithSecret> {
    return request(this.config, { method: 'POST', path: '/v1/webhook-endpoints', body, retryable: false, responseType: 'json' });
  }

  /** Endpoints activos del ambiente de la llave, sin secretos ni paginación. */
  list(): Promise<WebhookEndpointList> {
    return request(this.config, { method: 'GET', path: '/v1/webhook-endpoints', retryable: true, responseType: 'json' });
  }

  /** Desactiva el endpoint (no lo borra ni se puede reactivar). Responde 204 sin cuerpo. */
  disable(id: string): Promise<void> {
    return request(this.config, { method: 'DELETE', path: `/v1/webhook-endpoints/${enc(id)}`, retryable: true, responseType: 'none' });
  }
}
