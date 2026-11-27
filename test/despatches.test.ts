import { afterEach, describe, expect, it } from 'vitest';
import { Tikkedo, type DespatchCreateParams } from '../src/index.js';
import { json, startFakeApi } from './fake-server.js';

const ID = 'c2f5d1e3-6d8b-4a2f-8b54-3a7e9f2d8b01';
const despatch = {
  id: ID,
  object: 'despatch',
  despatchType: '09',
  number: 'T001-42',
  status: 'validated',
  environment: 'sandbox',
  issuer: { ruc: '20123456789' },
  issueDate: '2026-11-27',
  recipient: { documentNumber: '20123456789', name: 'Comercial Andina SAC' },
  transfer: { reasonCode: '01', mode: '01', startDate: '2026-11-28' },
  sunat: { code: null, message: null, ticket: null, validationErrors: [], ruleFindings: [] },
  hash: null,
  links: { xml: '', cdr: '', pdf: '' },
  createdAt: '2026-11-27T10:00:00Z',
  updatedAt: '2026-11-27T10:00:00Z',
};
const guia: DespatchCreateParams = {
  despatchType: '09',
  series: 'T001',
  recipient: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
  transfer: {
    reasonCode: '01',
    mode: '01',
    startDate: '2026-11-28',
    grossWeight: 120.5,
    origin: { ubigeo: '150101', address: 'Av. Argentina 1450, Lima' },
    destination: { ubigeo: '040101', address: 'Calle Mercaderes 210, Arequipa' },
  },
  carrier: { ruc: '20456789012', name: 'Transportes del Sur SAC' },
  items: [{ description: 'Caja de café molido 250 g x 24', quantity: 6, unitCode: 'BX' }],
};

let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());
const client = () => new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });

describe('despatches', () => {
  it('create con Idempotency-Key y Prefer', async () => {
    api = await startFakeApi({ 'POST /v1/despatches': (_req, res) => json(res, 201, despatch) });
    const d = await client().despatches.create(guia, { idempotencyKey: 'guia-77', respondAsync: true });
    expect(d.status).toBe('validated');
    expect(api.requests[0]!.headers['idempotency-key']).toBe('guia-77');
    expect(api.requests[0]!.headers.prefer).toBe('respond-async');
    expect(JSON.parse(api.requests[0]!.body)).toEqual(guia);
  });

  it('create genera una llave si no se indica', async () => {
    api = await startFakeApi({ 'POST /v1/despatches': (_req, res) => json(res, 201, despatch) });
    await client().despatches.create(guia);
    expect(api.requests[0]!.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('retrieve, xml, cdr y pdf', async () => {
    const bytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]);
    const raw = (type: string, body: string | Buffer) => (_req: unknown, res: import('node:http').ServerResponse) => {
      res.writeHead(200, { 'Content-Type': type });
      res.end(body);
    };
    api = await startFakeApi({
      [`GET /v1/despatches/${ID}`]: (_req, res) => json(res, 200, despatch),
      [`GET /v1/despatches/${ID}/xml`]: raw('application/xml', '<DespatchAdvice/>'),
      [`GET /v1/despatches/${ID}/cdr`]: raw('application/zip', bytes),
      [`GET /v1/despatches/${ID}/pdf`]: raw('application/pdf', bytes),
    });
    const c = client();
    expect((await c.despatches.retrieve(ID)).number).toBe('T001-42');
    expect(await c.despatches.xml(ID)).toBe('<DespatchAdvice/>');
    expect((await c.despatches.cdr(ID)).equals(bytes)).toBe(true);
    expect((await c.despatches.pdf(ID)).equals(bytes)).toBe(true);
  });

  it('list pagina con nextCursor', async () => {
    api = await startFakeApi({
      'GET /v1/despatches': [
        (_req, res) => json(res, 200, { object: 'list', data: [despatch], hasMore: true, nextCursor: ID }),
        (_req, res) => json(res, 200, { object: 'list', data: [{ ...despatch, number: 'T001-41' }], hasMore: false, nextCursor: null }),
      ],
    });
    const numbers: string[] = [];
    for await (const d of client().despatches.list({ despatchType: '09' })) numbers.push(d.number);
    expect(numbers).toEqual(['T001-42', 'T001-41']);
    expect(api.requests[1]!.query.get('startingAfter')).toBe(ID);
    expect(api.requests[1]!.query.get('despatchType')).toBe('09');
  });
});
