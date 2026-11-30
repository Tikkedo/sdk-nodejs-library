import type { CoreConfig } from './core.js';
import { TikkedoError } from './errors.js';
import { Despatches } from './resources/despatches.js';
import { Documents } from './resources/documents.js';
import { Lookups } from './resources/lookups.js';
import { Perceptions } from './resources/perceptions.js';
import { Retentions } from './resources/retentions.js';
import { SeriesResource } from './resources/series.js';
import { Status } from './resources/status.js';
import { WebhookEndpoints } from './resources/webhook-endpoints.js';
import { webhooks } from './webhooks.js';

/** Opciones del cliente. */
export interface TikkedoOptions {
  /** Llave `tk_test_…` (sandbox) o `tk_live_…` (producción). Por defecto, `process.env.TIKKEDO_API_KEY`. */
  apiKey?: string;
  /** Por defecto `https://api.tikkedo.com`. */
  baseUrl?: string;
  /**
   * Tiempo máximo por intento, en milisegundos. Por defecto 60 000: la emisión espera unos segundos
   * la respuesta de SUNAT dentro de la misma petición.
   */
  timeoutMs?: number;
  /** Reintentos ante cortes de red, 429 y 5xx (solo cuando es seguro repetir). Por defecto 2. */
  maxRetries?: number;
  /** Implementación de `fetch`; por defecto la global de Node 18+. */
  fetch?: typeof fetch;
}

/** Cliente de la API de Tikkedo (https://docs.tikkedo.com). */
export class Tikkedo {
  /** Verificación de firmas de webhooks; también disponible sin instanciar el cliente. */
  static readonly webhooks = webhooks;
  readonly webhooks = webhooks;

  readonly documents: Documents;
  readonly despatches: Despatches;
  readonly retentions: Retentions;
  readonly perceptions: Perceptions;
  readonly series: SeriesResource;
  readonly webhookEndpoints: WebhookEndpoints;
  readonly status: Status;
  /** Consultas: padrón RUC, tipo de cambio y ubigeos. */
  readonly lookups: Lookups;

  constructor(options: TikkedoOptions = {}) {
    const apiKey = options.apiKey ?? process.env.TIKKEDO_API_KEY;
    if (!apiKey) {
      throw new TikkedoError('Falta la llave de API: pasa `apiKey` o define la variable de entorno TIKKEDO_API_KEY.', {
        code: 'MISSING_API_KEY',
      });
    }
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== 'function') {
      throw new TikkedoError('No hay `fetch` disponible: usa Node.js 18 o superior, o pasa `fetch` en las opciones.');
    }
    const config: CoreConfig = {
      apiKey,
      baseUrl: options.baseUrl ?? 'https://api.tikkedo.com',
      timeoutMs: options.timeoutMs ?? 60_000,
      maxRetries: options.maxRetries ?? 2,
      fetch: fetchImpl,
    };
    this.documents = new Documents(config);
    this.despatches = new Despatches(config);
    this.retentions = new Retentions(config);
    this.perceptions = new Perceptions(config);
    this.series = new SeriesResource(config);
    this.webhookEndpoints = new WebhookEndpoints(config);
    this.status = new Status(config);
    this.lookups = new Lookups(config);
  }
}
