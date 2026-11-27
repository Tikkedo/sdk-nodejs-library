import { request, type CoreConfig } from '../core.js';
import type { Series, SeriesList, SeriesListParams, SeriesSetLastNumberParams } from '../types.js';

/** Series y correlativos de un RUC: `/v1/series`. */
export class SeriesResource {
  constructor(private readonly config: CoreConfig) {}

  /** Series usadas en el ambiente de la llave, con el último número asignado. */
  list(params: SeriesListParams): Promise<SeriesList> {
    return request(this.config, { method: 'GET', path: '/v1/series', query: { issuerRuc: params.issuerRuc }, retryable: true, responseType: 'json' });
  }

  /**
   * Indica el último número ya emitido con la serie en otro sistema. Solo sube el contador
   * (un número menor no cambia nada), por eso es seguro reintentarlo.
   */
  setLastNumber(body: SeriesSetLastNumberParams): Promise<Series> {
    return request(this.config, { method: 'POST', path: '/v1/series', body, retryable: true, responseType: 'json' });
  }
}
