import { afterEach, describe, expect, it } from 'vitest';
import { Tikkedo, type DocumentCreateParams, type DocumentDetail } from '../src/index.js';
import { DOC_ID, fakeDocument, json, startFakeApi } from './fake-server.js';

const factura: DocumentCreateParams = {
  documentType: '01',
  series: 'F001',
  currency: 'PEN',
  customer: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
  items: [{ description: 'Servicio de soporte', quantity: 1, unitPrice: 118, taxCode: '10' }],
};

let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());

const client = (opts: { maxRetries?: number } = {}) => new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl, ...opts });

describe('documents', () => {
  it('create envía el cuerpo, la llave y una Idempotency-Key generada', async () => {
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 201, fakeDocument()) });
    const doc = await client().documents.create(factura);
    expect(doc.number).toBe('F001-1');
    const [req] = api.requests;
    expect(req!.headers.authorization).toBe('Bearer tk_test_abc');
    expect(req!.headers['content-type']).toBe('application/json');
    expect(req!.headers['user-agent']).toMatch(/^tikkedo-node\//);
    expect(req!.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(req!.headers.prefer).toBeUndefined();
    expect(JSON.parse(req!.body)).toEqual(factura);
  });

  it('create envía customer.email (opcional) tal cual', async () => {
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 201, fakeDocument()) });
    const conCorreo: DocumentCreateParams = { ...factura, customer: { ...factura.customer, email: 'compras@andina.pe' } };
    await client().documents.create(conCorreo);
    expect(JSON.parse(api.requests[0]!.body).customer.email).toBe('compras@andina.pe');
  });

  it('create envía descuentos, recargo y simulate tal cual; la respuesta trae discount, charge y simulation', async () => {
    const totals = { taxed: 256.5, exonerated: 47.5, unaffected: 0, igv: 46.17, discount: 46, charge: 30.4, total: 380.57 };
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 201, { ...fakeDocument(), totals, simulation: 'observed' }) });
    const body: DocumentCreateParams = {
      ...factura, items: [{ description: 'Menú', quantity: 3, unitPrice: 118, discount: { percent: 10 } }],
      discount: { amount: '20.00' }, consumptionCharge: { percent: 10 }, simulate: 'observed',
    };
    const doc = await client().documents.create(body);
    expect(JSON.parse(api.requests[0]!.body)).toEqual(body);
    expect([doc.totals.discount, doc.totals.charge, doc.simulation]).toEqual([46, 30.4, 'observed']);
  });

  it('nota con reference.lines, sin items; retrieve devuelve las líneas numeradas', async () => {
    const items = [{ line: 1, description: 'Menú', quantity: '3', unitCode: 'NIU', unitValue: '100', taxCode: '10', discount: '30.00' }];
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 201, fakeDocument()), [`GET /v1/documents/${DOC_ID}`]: (_req, res) => json(res, 200, { ...fakeDocument(), items }) });
    const detail: DocumentDetail = await client().documents.retrieve(DOC_ID);
    const body: DocumentCreateParams = {
      documentType: '07', series: 'FC01', customer: factura.customer, reasonCode: '07',
      reference: { documentType: '01', number: 'F001-1', lines: [{ line: detail.items[0]!.line, quantity: 1 }] },
    };
    await client().documents.create(body);
    expect(JSON.parse(api.requests[1]!.body)).toEqual(body);
    await client().documents.create({ ...body, reference: { ...body.reference!, lines: 'all' } });
    expect(JSON.parse(api.requests[2]!.body).reference.lines).toBe('all');
  });

  it('create usa la idempotencyKey indicada y respondAsync envía Prefer', async () => {
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 202, fakeDocument({ status: 'pending' })) });
    const doc = await client().documents.create(factura, { idempotencyKey: 'pedido-1042', respondAsync: true });
    expect(doc.status).toBe('pending');
    expect(api.requests[0]!.headers['idempotency-key']).toBe('pedido-1042');
    expect(api.requests[0]!.headers.prefer).toBe('respond-async');
  });

  it('create reutiliza la misma Idempotency-Key y el mismo cuerpo al reintentar un 500', async () => {
    api = await startFakeApi({
      'POST /v1/documents': [
        (_req, res) => json(res, 500, { error: 'INTERNAL_ERROR', message: 'error interno' }),
        (_req, res) => json(res, 201, fakeDocument(), { 'Idempotent-Replayed': 'true' }),
      ],
    });
    await client().documents.create(factura);
    expect(api.requests).toHaveLength(2);
    const [a, b] = api.requests;
    expect(b!.headers['idempotency-key']).toBe(a!.headers['idempotency-key']);
    expect(b!.body).toBe(a!.body);
  });

  it('cada llamada a create genera una llave distinta', async () => {
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 201, fakeDocument()) });
    const c = client();
    await c.documents.create(factura);
    await c.documents.create(factura);
    expect(api.requests[0]!.headers['idempotency-key']).not.toBe(api.requests[1]!.headers['idempotency-key']);
  });

  it('retrieve', async () => {
    api = await startFakeApi({ [`GET /v1/documents/${DOC_ID}`]: (_req, res) => json(res, 200, fakeDocument()) });
    expect((await client().documents.retrieve(DOC_ID)).id).toBe(DOC_ID);
  });

  it('void envía reason y no reintenta un 500', async () => {
    api = await startFakeApi({
      [`POST /v1/documents/${DOC_ID}/void`]: (_req, res) => json(res, 500, { error: 'INTERNAL_ERROR', message: 'x' }),
    });
    await expect(client().documents.void(DOC_ID, { reason: 'Error en el RUC del cliente' })).rejects.toMatchObject({ status: 500 });
    expect(api.requests).toHaveLength(1);
    expect(JSON.parse(api.requests[0]!.body)).toEqual({ reason: 'Error en el RUC del cliente' });
  });

  it('void devuelve el comprobante con void.status requested', async () => {
    const voided = fakeDocument({
      void: { status: 'requested', reason: 'Error', requestedBy: 'API · ERP', requestedAt: '2026-11-27T11:00:00Z', sunatMessage: null },
    });
    api = await startFakeApi({ [`POST /v1/documents/${DOC_ID}/void`]: (_req, res) => json(res, 202, voided) });
    const doc = await client().documents.void(DOC_ID, { reason: 'Error' });
    expect(doc.void?.status).toBe('requested');
  });

  it('xml devuelve texto', async () => {
    api = await startFakeApi({
      [`GET /v1/documents/${DOC_ID}/xml`]: (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end('<?xml version="1.0"?><Invoice/>');
      },
    });
    expect(await client().documents.xml(DOC_ID)).toBe('<?xml version="1.0"?><Invoice/>');
  });

  it('cdr y pdf devuelven los bytes exactos', async () => {
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x10]);
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from([0x00, 0xe2, 0xe3, 0xcf, 0xd3, 0xff])]);
    api = await startFakeApi({
      [`GET /v1/documents/${DOC_ID}/cdr`]: (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/zip' });
        res.end(zip);
      },
      [`GET /v1/documents/${DOC_ID}/pdf`]: (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/pdf' });
        res.end(pdf);
      },
    });
    const c = client();
    expect((await c.documents.cdr(DOC_ID)).equals(zip)).toBe(true);
    const got = await c.documents.pdf(DOC_ID, { format: 'ticket' });
    expect(Buffer.isBuffer(got)).toBe(true);
    expect(got.equals(pdf)).toBe(true);
    expect(api.requests[1]!.query.get('format')).toBe('ticket');
    await c.documents.pdf(DOC_ID);
    expect(api.requests[2]!.query.has('format')).toBe(false);
  });

  it('list con await da la primera página; for await recorre todas con el cursor', async () => {
    const ids = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'];
    api = await startFakeApi({
      'GET /v1/documents': (req, res) => {
        const i = req.query.get('startingAfter') ? ids.indexOf(req.query.get('startingAfter')!) + 1 : 0;
        const id = ids[i]!;
        const hasMore = i < ids.length - 1;
        json(res, 200, { object: 'list', data: [fakeDocument({ id })], hasMore, nextCursor: hasMore ? id : null });
      },
    });
    const c = client();
    const page = await c.documents.list({ limit: 1, status: 'accepted', documentType: '01,03' });
    expect(page.data.map((d) => d.id)).toEqual([ids[0]]);
    expect(page.hasMore).toBe(true);

    const seen: string[] = [];
    for await (const doc of c.documents.list({ limit: 1, status: 'accepted', documentType: '01,03' })) seen.push(doc.id);
    expect(seen).toEqual(ids);
    const iterated = api.requests.slice(1);
    expect(iterated.map((r) => r.query.get('startingAfter'))).toEqual([null, ids[0], ids[1]]);
    expect(iterated.every((r) => r.query.get('status') === 'accepted' && r.query.get('documentType') === '01,03' && r.query.get('limit') === '1')).toBe(true);
  });

  it('list respeta un startingAfter inicial', async () => {
    api = await startFakeApi({ 'GET /v1/documents': (_req, res) => json(res, 200, { object: 'list', data: [], hasMore: false, nextCursor: null }) });
    await client().documents.list({ startingAfter: DOC_ID });
    expect(api.requests[0]!.query.get('startingAfter')).toBe(DOC_ID);
  });
});
