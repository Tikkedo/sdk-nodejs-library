import { afterEach, describe, expect, it } from 'vitest';
import { Tikkedo } from '../src/index.js';
import { json, startFakeApi } from './fake-server.js';

const WH = 'd3a6e2f4-7e9c-4b3a-9c65-4b8f0a3e9c12';
let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());
const client = () => new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });

describe('series', () => {
  it('list envía issuerRuc y setLastNumber el cuerpo', async () => {
    api = await startFakeApi({
      'GET /v1/series': (_req, res) => json(res, 200, { data: [{ series: 'F001', lastNumber: 12 }] }),
      'POST /v1/series': (_req, res) => json(res, 200, { series: 'F001', lastNumber: 500 }),
    });
    const c = client();
    expect((await c.series.list({ issuerRuc: '20123456789' })).data[0]).toEqual({ series: 'F001', lastNumber: 12 });
    expect(api.requests[0]!.query.get('issuerRuc')).toBe('20123456789');
    const s = await c.series.setLastNumber({ issuerRuc: '20123456789', series: 'F001', lastNumber: 500 });
    expect(s.lastNumber).toBe(500);
    expect(JSON.parse(api.requests[1]!.body)).toEqual({ issuerRuc: '20123456789', series: 'F001', lastNumber: 500 });
  });
});

describe('webhookEndpoints', () => {
  it('create, list y disable (204)', async () => {
    const endpoint = { id: WH, url: 'https://erp.example.com/hooks', events: ['document.*'], enabled: true, createdAt: '2026-11-27T10:00:00Z' };
    api = await startFakeApi({
      'POST /v1/webhook-endpoints': (_req, res) => json(res, 201, { ...endpoint, secret: 'whsec_abc' }),
      'GET /v1/webhook-endpoints': (_req, res) => json(res, 200, { data: [endpoint] }),
      [`DELETE /v1/webhook-endpoints/${WH}`]: (_req, res) => {
        res.writeHead(204);
        res.end();
      },
    });
    const c = client();
    const created = await c.webhookEndpoints.create({ url: endpoint.url, events: ['document.*'] });
    expect(created.secret).toBe('whsec_abc');
    expect((await c.webhookEndpoints.list()).data).toHaveLength(1);
    await expect(c.webhookEndpoints.disable(WH)).resolves.toBeUndefined();
    expect(api.requests[2]!.method).toBe('DELETE');
  });

  it('create no se reintenta ante un 5xx (evita endpoints duplicados)', async () => {
    api = await startFakeApi({ 'POST /v1/webhook-endpoints': (_req, res) => json(res, 503, { error: 'INTERNAL_ERROR', message: 'x' }) });
    await expect(client().webhookEndpoints.create({ url: 'https://x.example.com' })).rejects.toMatchObject({ status: 503 });
    expect(api.requests).toHaveLength(1);
  });
});

describe('status', () => {
  it('summary', async () => {
    const summary = { services: [], lastCheckAt: null, incidents: [] };
    api = await startFakeApi({ 'GET /status/v1/summary': (_req, res) => json(res, 200, summary) });
    expect(await client().status.summary()).toEqual(summary);
  });
});
