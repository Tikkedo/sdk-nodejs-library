import { afterEach, describe, expect, it } from 'vitest';
import {
  ApiError,
  AuthenticationError,
  ConflictError,
  ConnectionError,
  NotFoundError,
  PermissionError,
  RateLimitError,
  Tikkedo,
  TikkedoError,
  ValidationError,
} from '../src/index.js';
import { DOC_ID, json, startFakeApi } from './fake-server.js';

let api: Awaited<ReturnType<typeof startFakeApi>>;
afterEach(() => api?.close());

describe('mapeo de errores', () => {
  const cases = [
    [400, 'INVALID_JSON', TikkedoError],
    [401, 'UNAUTHORIZED', AuthenticationError],
    [403, 'PRODUCTION_NOT_ENABLED', PermissionError],
    [404, 'NOT_FOUND', NotFoundError],
    [409, 'NUMBER_IN_USE', ConflictError],
    [413, 'PAYLOAD_TOO_LARGE', TikkedoError],
    [422, 'VALIDATION_ERROR', ValidationError],
    [429, 'RATE_LIMITED', RateLimitError],
    [500, 'INTERNAL_ERROR', ApiError],
    [503, 'PDF_UNAVAILABLE', ApiError],
  ] as const;

  for (const [status, code, Cls] of cases) {
    it(`${status} ${code} → ${Cls.name}`, async () => {
      api = await startFakeApi({
        [`GET /v1/documents/${DOC_ID}`]: (_req, res) => json(res, status, { error: code, message: `mensaje ${code}` }, { 'X-Request-Id': 'req_123' }),
      });
      const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl, maxRetries: 0 });
      const error = await c.documents.retrieve(DOC_ID).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Cls);
      expect(error).toBeInstanceOf(TikkedoError);
      expect(error).toMatchObject({ status, code, message: `mensaje ${code}`, requestId: 'req_123', name: Cls.name });
    });
  }

  it('requestId sale de X-Request-Id y, si falta, del cuerpo', async () => {
    api = await startFakeApi({
      [`GET /v1/documents/${DOC_ID}`]: [
        (_req, res) => json(res, 404, { error: 'NOT_FOUND', message: 'x', requestId: 'req_body' }, { 'X-Request-Id': 'req_header' }),
        (_req, res) => json(res, 404, { error: 'NOT_FOUND', message: 'x', requestId: 'req_body' }),
      ],
    });
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });
    await expect(c.documents.retrieve(DOC_ID)).rejects.toMatchObject({ requestId: 'req_header' });
    await expect(c.documents.retrieve(DOC_ID)).rejects.toMatchObject({ requestId: 'req_body' });
  });

  it('422 trae details y no se reintenta', async () => {
    const details = [{ field: 'items.0.quantity', message: 'debe ser un número positivo con hasta 10 decimales' }];
    api = await startFakeApi({
      'POST /v1/documents': (_req, res) => json(res, 422, { error: 'VALIDATION_ERROR', message: 'La solicitud tiene datos inválidos', details }),
    });
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });
    const error = (await c.documents
      .create({ documentType: '01', series: 'F001', customer: { documentType: '6', documentNumber: '1', name: 'x' }, items: [{ description: 'x', quantity: -1 }] })
      .catch((e: unknown) => e)) as ValidationError;
    expect(error).toBeInstanceOf(ValidationError);
    expect(error.details).toEqual(details);
    expect(api.requests).toHaveLength(1);
  });

  it('409 IDEMPOTENCY_KEY_REUSED no se reintenta', async () => {
    api = await startFakeApi({ 'POST /v1/documents': (_req, res) => json(res, 409, { error: 'IDEMPOTENCY_KEY_REUSED', message: 'x' }) });
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl });
    await expect(c.documents.create({} as never, { idempotencyKey: 'k' })).rejects.toBeInstanceOf(ConflictError);
    expect(api.requests).toHaveLength(1);
  });

  it('429 sin reintentos disponibles expone retryAfter', async () => {
    api = await startFakeApi({ 'GET /v1/webhook-endpoints': (_req, res) => json(res, 429, { error: 'RATE_LIMITED', message: 'x' }, { 'Retry-After': '7' }) });
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl, maxRetries: 0 });
    const error = (await c.webhookEndpoints.list().catch((e: unknown) => e)) as RateLimitError;
    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.retryAfter).toBe(7);
  });

  it('cuerpo no JSON conserva el estado HTTP', async () => {
    api = await startFakeApi({
      'GET /status/v1/summary': (_req, res) => {
        res.writeHead(502, { 'Content-Type': 'text/html' });
        res.end('<h1>Bad gateway</h1>');
      },
    });
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl: api.baseUrl, maxRetries: 0 });
    await expect(c.status.summary()).rejects.toMatchObject({ name: 'ApiError', status: 502, code: undefined, message: 'HTTP 502' });
  });

  it('sin servidor → ConnectionError con cause', async () => {
    api = await startFakeApi({});
    const baseUrl = api.baseUrl;
    await api.close();
    const c = new Tikkedo({ apiKey: 'tk_test_abc', baseUrl, maxRetries: 0 });
    const error = (await c.status.summary().catch((e: unknown) => e)) as ConnectionError;
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error.cause).toBeDefined();
  });
});
