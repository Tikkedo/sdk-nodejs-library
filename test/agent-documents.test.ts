import { afterEach, describe, expect, it } from 'vitest';
import { ConflictError, Tikkedo, webhooks, type PerceptionCreateParams, type RetentionCreateParams } from '../src/index.js';
import { json, startFakeApi } from './fake-server.js';

const ID = 'd3a6e2f4-7e9c-4b3a-9c65-4b8fa03e9c12';
const line = { number: 'F001-128', issueDate: '2026-11-27', total: '1180.00', payment: { number: 1, amount: '1180.00', date: '2026-11-27' } };
const retention: RetentionCreateParams = {
  series: 'R001',
  supplier: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
  items: [{ ...line, documentType: '01' }],
};
const perception: PerceptionCreateParams = {
  series: 'P001',
  regime: '02',
  customer: { documentType: '1', documentNumber: '45678912', name: 'Juan Pérez' },
  items: [{ ...line, documentType: '03', number: 'B001-9' }],
};
const agentDocument = (object: string, number: string) => ({ id: ID, object, number, status: 'pending', void: null });

let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());
const client = () => new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });

describe.each([
  { path: 'retentions', body: retention, number: 'R001-1' },
  { path: 'perceptions', body: perception, number: 'P001-1' },
] as const)('$path', ({ path, body, number }) => {
  const object = path.slice(0, -1);
  const create = (options = {}) =>
    path === 'retentions' ? client().retentions.create(retention, options) : client().perceptions.create(perception, options);

  it('create reintenta un 5xx con la misma Idempotency-Key y el mismo cuerpo', async () => {
    api = await startFakeApi({
      [`POST /v1/${path}`]: [
        (_req, res) => json(res, 500, { error: 'INTERNAL_ERROR', message: 'x' }),
        (_req, res) => json(res, 202, agentDocument(object, number)),
      ],
    });
    expect((await create({ respondAsync: true })).number).toBe(number);
    const [first, second] = api.requests;
    expect(first!.headers['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(second!.headers['idempotency-key']).toBe(first!.headers['idempotency-key']);
    expect(second!.body).toBe(first!.body);
    expect(second!.headers.prefer).toBe('respond-async');
    expect(JSON.parse(first!.body)).toEqual(body);
  });

  it('create usa la llave indicada', async () => {
    api = await startFakeApi({ [`POST /v1/${path}`]: (_req, res) => json(res, 201, agentDocument(object, number)) });
    await create({ idempotencyKey: 'pago-77' });
    expect(api.requests[0]!.headers['idempotency-key']).toBe('pago-77');
  });

  it('void envía reason y no se reintenta ante un 5xx', async () => {
    api = await startFakeApi({ [`POST /v1/${path}/${ID}/void`]: (_req, res) => json(res, 500, { error: 'INTERNAL_ERROR', message: 'x' }) });
    await expect(client()[path].void(ID, { reason: 'Error en el proveedor' })).rejects.toMatchObject({ status: 500 });
    expect(api.requests).toHaveLength(1);
    expect(JSON.parse(api.requests[0]!.body)).toEqual({ reason: 'Error en el proveedor' });
  });

  it('cancelVoid va sin cuerpo y no se reintenta ante un 5xx', async () => {
    api = await startFakeApi({ [`POST /v1/${path}/${ID}/void/cancel`]: [(_req, res) => json(res, 200, agentDocument(object, number)), (_req, res) => json(res, 500, { error: 'INTERNAL_ERROR', message: 'x' })] });
    expect((await client()[path].cancelVoid(ID)).void).toBeNull();
    expect(api.requests[0]!.body).toBe('');
    expect(api.requests[0]!.headers['content-type']).toBeUndefined();
    await expect(client()[path].cancelVoid(ID)).rejects.toMatchObject({ status: 500 });
    expect(api.requests).toHaveLength(2);
  });

  it.each(['VOID_ALREADY_SENT', 'NO_PENDING_VOID'])('cancelVoid: 409 %s llega como ConflictError', async (code) => {
    api = await startFakeApi({ [`POST /v1/${path}/${ID}/void/cancel`]: (_req, res) => json(res, 409, { error: code, message: 'x' }) });
    const error = await client()[path].cancelVoid(ID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toMatchObject({ code });
  });

  it('retrieve, xml, cdr y pdf', async () => {
    const bytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff]);
    const raw = (type: string, content: string | Buffer) => (_req: unknown, res: import('node:http').ServerResponse) => {
      res.writeHead(200, { 'Content-Type': type });
      res.end(content);
    };
    api = await startFakeApi({
      [`GET /v1/${path}/${ID}`]: (_req, res) => json(res, 200, agentDocument(object, number)),
      [`GET /v1/${path}/${ID}/xml`]: raw('application/xml', '<xml/>'),
      [`GET /v1/${path}/${ID}/cdr`]: raw('application/zip', bytes),
      [`GET /v1/${path}/${ID}/pdf`]: raw('application/pdf', bytes),
    });
    const resource = client()[path];
    expect((await resource.retrieve(ID)).number).toBe(number);
    expect(await resource.xml(ID)).toBe('<xml/>');
    expect((await resource.cdr(ID)).equals(bytes)).toBe(true);
    expect((await resource.pdf(ID)).equals(bytes)).toBe(true);
    await resource.pdf(ID, { format: 'ticket' });
    expect(api.requests.slice(-2).map((r) => r.query.get('format'))).toEqual([null, 'ticket']);
  });

  it('list pagina con nextCursor y conserva los filtros', async () => {
    api = await startFakeApi({
      [`GET /v1/${path}`]: [
        (_req, res) => json(res, 200, { object: 'list', data: [agentDocument(object, number)], hasMore: true, nextCursor: ID }),
        (_req, res) => json(res, 200, { object: 'list', data: [agentDocument(object, `${body.series}-2`)], hasMore: false, nextCursor: null }),
      ],
    });
    const numbers: string[] = [];
    for await (const d of client()[path].list({ status: 'pending', issueDateFrom: '2026-11-01' })) numbers.push(d.number);
    expect(numbers).toEqual([number, `${body.series}-2`]);
    expect(api.requests[1]!.query.get('startingAfter')).toBe(ID);
    expect(api.requests[1]!.query.get('status')).toBe('pending');
  });

  it('el webhook de la reversión llega con su kind', () => {
    const raw = JSON.stringify({ id: 'evt_1', type: 'document.voided', created: '2026-11-27T10:00:00Z', environment: 'sandbox', data: { documentId: ID, ruc: '20000000001', kind: object, number, status: 'voided', sunat: { code: '0', message: null }, hash: null } });
    const event = webhooks.constructEvent(raw, webhooks.sign(raw, 'whsec_x'), 'whsec_x');
    expect(event.type === 'document.voided' && (event.data.kind === 'retention' || event.data.kind === 'perception') && event.data.kind).toBe(object);
  });
});
