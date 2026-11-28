import { afterEach, describe, expect, it } from 'vitest';
import { ApiError, NotFoundError, Tikkedo } from '../src/index.js';
import { json, startFakeApi } from './fake-server.js';

let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());
const client = (maxRetries = 0) => new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl, maxRetries });

const BCP = {
  object: 'ruc', ruc: '20100047218', name: 'BANCO DE CREDITO DEL PERU', taxpayerStatus: 'ACTIVO', domicileCondition: 'HABIDO',
  address: 'CAL. CENTENARIO NRO. 156', ubigeo: '150114', district: 'LA MOLINA', province: 'LIMA', department: 'LIMA', padronDate: '2026-11-26',
};

describe('lookups', () => {
  it('ruc envía { ruc } por POST', async () => {
    api = await startFakeApi({ 'POST /v1/lookups/ruc': (_req, res) => json(res, 200, BCP) });
    expect((await client().lookups.ruc('20100047218')).name).toBe('BANCO DE CREDITO DEL PERU');
    expect(JSON.parse(api.requests[0]!.body)).toEqual({ ruc: '20100047218' });
  });

  it('exchangeRate con y sin fecha', async () => {
    const rate = { object: 'exchange_rate', date: '2026-11-22', buy: '3.470', sell: '3.484', currency: 'USD', publishedDate: '2026-11-21', source: 'sunat' };
    api = await startFakeApi({ 'GET /v1/exchange-rate': [(_req, res) => json(res, 200, rate), (_req, res) => json(res, 200, rate)] });
    expect((await client().lookups.exchangeRate({ date: '2026-11-22' })).sell).toBe('3.484');
    await client().lookups.exchangeRate();
    expect(api.requests[0]!.query.get('date')).toBe('2026-11-22');
    expect(api.requests[1]!.query.has('date')).toBe(false);
  });

  it('ubigeos busca con q y limit; ubigeo trae uno por código', async () => {
    const lince = { code: '150116', department: 'LIMA', province: 'LIMA', district: 'LINCE' };
    api = await startFakeApi({
      'GET /v1/lookups/ubigeos': (_req, res) => json(res, 200, { object: 'list', data: [lince] }),
      'GET /v1/lookups/ubigeos/150116': (_req, res) => json(res, 200, lince),
    });
    expect((await client().lookups.ubigeos({ q: 'lince', limit: 5 })).data).toEqual([lince]);
    expect(Object.fromEntries(api.requests[0]!.query)).toEqual({ q: 'lince', limit: '5' });
    expect((await client().lookups.ubigeo('150116')).district).toBe('LINCE');
  });

  it('errores: NotFoundError con RUC_NOT_FOUND; LOOKUP_UNAVAILABLE es ApiError y se reintenta', async () => {
    api = await startFakeApi({
      'POST /v1/lookups/ruc': [
        (_req, res) => json(res, 404, { error: 'RUC_NOT_FOUND', message: 'El RUC no figura en el padrón' }),
        (_req, res) => json(res, 503, { error: 'LOOKUP_UNAVAILABLE', message: 'El servicio de consultas no respondió' }),
        (_req, res) => json(res, 503, { error: 'LOOKUP_UNAVAILABLE', message: 'El servicio de consultas no respondió' }),
        (_req, res) => json(res, 200, BCP),
      ],
    });
    const notFound = await client().lookups.ruc('20000000001').catch((e: unknown) => e);
    expect(notFound).toBeInstanceOf(NotFoundError);
    expect((notFound as NotFoundError).code).toBe('RUC_NOT_FOUND');
    const unavailable = await client().lookups.ruc('20100047218').catch((e: unknown) => e);
    expect(unavailable).toBeInstanceOf(ApiError);
    expect((unavailable as ApiError).code).toBe('LOOKUP_UNAVAILABLE');
    // Es de solo lectura: un 503 se reintenta aunque sea POST.
    expect((await client(1).lookups.ruc('20100047218')).ruc).toBe('20100047218');
    expect(api.requests).toHaveLength(4);
  });
});
