import { request, type CoreConfig } from '../core.js';
import type { ExchangeRate, ExchangeRateParams, RucInfo, Ubigeo, UbigeoList, UbigeoSearchParams } from '../types.js';

/**
 * Consultas de datos públicos: padrón RUC de SUNAT, tipo de cambio y ubigeos del INEI. Funcionan con llaves
 * `tk_test_` y `tk_live_`. Son de solo lectura, por eso se reintentan (también la consulta de RUC, que es un POST).
 * Errores: `NotFoundError` con `code` `RUC_NOT_FOUND`, `EXCHANGE_RATE_NOT_FOUND` o `UBIGEO_NOT_FOUND`, y `ApiError` con
 * `code` `LOOKUP_UNAVAILABLE` si el servicio de consultas no respondió (reintentable).
 */
export class Lookups {
  constructor(private readonly config: CoreConfig) {}

  /** Razón social, estado, condición y domicilio fiscal de un RUC (11 dígitos con dígito verificador válido). */
  ruc(ruc: string): Promise<RucInfo> {
    return request(this.config, { method: 'POST', path: '/v1/lookups/ruc', body: { ruc }, retryable: true, responseType: 'json' });
  }

  /** Tipo de cambio del dólar de SUNAT. Sin `date`, el de hoy en Lima; sin publicación ese día, el último publicado. */
  exchangeRate(params: ExchangeRateParams = {}): Promise<ExchangeRate> {
    return request(this.config, { method: 'GET', path: '/v1/exchange-rate', query: { date: params.date }, retryable: true, responseType: 'json' });
  }

  /** Distritos del INEI por nombre de distrito, provincia o departamento, o por el inicio del código (hasta 20). */
  ubigeos(params: UbigeoSearchParams): Promise<UbigeoList> {
    return request(this.config, { method: 'GET', path: '/v1/lookups/ubigeos', query: { q: params.q, limit: params.limit }, retryable: true, responseType: 'json' });
  }

  /** Un ubigeo por su código de 6 dígitos. */
  ubigeo(code: string): Promise<Ubigeo> {
    return request(this.config, { method: 'GET', path: `/v1/lookups/ubigeos/${encodeURIComponent(code)}`, retryable: true, responseType: 'json' });
  }
}
