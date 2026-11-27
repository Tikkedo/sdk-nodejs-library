import { request, type CoreConfig } from '../core.js';
import type { StatusSummary } from '../types.js';

/** Estado público de SUNAT y de la API (`/status/v1/summary`), el mismo de status.tikkedo.com. */
export class Status {
  constructor(private readonly config: CoreConfig) {}

  /** Estado actual, historial de 90 días e incidentes. La API lo cachea 30 s. */
  summary(): Promise<StatusSummary> {
    return request(this.config, { method: 'GET', path: '/status/v1/summary', retryable: true, responseType: 'json' });
  }
}
