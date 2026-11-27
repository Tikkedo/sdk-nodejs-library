import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, ConnectionError, RateLimitError, Tikkedo } from '../src/index.js';
import { backoffMs, parseRetryAfter } from '../src/core.js';
import { DOC_ID, fakeDocument } from './fake-server.js';

type Step = Response | Error;
/** fetch falso que responde los pasos en orden y registra cada llamada. */
function scriptedFetch(steps: Step[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const step = steps[Math.min(calls.length - 1, steps.length - 1)]!;
    if (step instanceof Error) throw step;
    return step.clone();
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}
const res = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('reintentos', () => {
  it('429 respeta Retry-After antes de reintentar', async () => {
    const { fetch, calls } = scriptedFetch([res(429, { error: 'RATE_LIMITED', message: 'x' }, { 'Retry-After': '2' }), res(200, fakeDocument())]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch });
    const p = c.documents.retrieve(DOC_ID);
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).resolves.toMatchObject({ id: DOC_ID });
    expect(calls).toHaveLength(2);
  });

  it('429 con Retry-After mayor a 60 s no espera y lanza RateLimitError', async () => {
    const { fetch, calls } = scriptedFetch([res(429, { error: 'RATE_LIMITED', message: 'x' }, { 'Retry-After': '120' })]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch });
    await expect(c.documents.retrieve(DOC_ID)).rejects.toMatchObject({ name: 'RateLimitError', retryAfter: 120 });
    expect(calls).toHaveLength(1);
  });

  it('429 también se reintenta en void (la API no procesó la petición)', async () => {
    const { fetch, calls } = scriptedFetch([res(429, { error: 'RATE_LIMITED', message: 'x' }, { 'Retry-After': '1' }), res(202, fakeDocument())]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch });
    const p = c.documents.void(DOC_ID, { reason: 'Error' });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p).resolves.toBeDefined();
    expect(calls).toHaveLength(2);
  });

  it('5xx se reintenta con backoff exponencial hasta maxRetries', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1); // sin jitter: 500 ms, 1000 ms, 2000 ms
    const { fetch, calls } = scriptedFetch([res(500, { error: 'INTERNAL_ERROR', message: 'x' })]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch, maxRetries: 3 });
    const p = c.status.summary().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(4);
    expect(await p).toBeInstanceOf(ApiError);
  });

  it('corte de red en create se reintenta con la misma Idempotency-Key', async () => {
    const { fetch, calls } = scriptedFetch([new TypeError('fetch failed'), res(201, fakeDocument())]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch });
    const p = c.documents.create({} as never);
    await vi.advanceTimersByTimeAsync(500);
    await expect(p).resolves.toMatchObject({ id: DOC_ID });
    const keys = calls.map((x) => (x.init.headers as Record<string, string>)['Idempotency-Key']);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(calls[1]!.init.body).toBe(calls[0]!.init.body);
  });

  it('corte de red en void no se reintenta', async () => {
    const { fetch, calls } = scriptedFetch([new TypeError('fetch failed')]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch });
    await expect(c.documents.void(DOC_ID, { reason: 'Error' })).rejects.toBeInstanceOf(ConnectionError);
    expect(calls).toHaveLength(1);
  });

  it('timeoutMs aborta el intento y da ConnectionError', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    ) as unknown as typeof globalThis.fetch;
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch, timeoutMs: 1000, maxRetries: 0 });
    const p = c.documents.retrieve(DOC_ID).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    const error = (await p) as ConnectionError;
    expect(error).toBeInstanceOf(ConnectionError);
    expect(error.message).toMatch(/1000 ms/);
  });

  it('maxRetries 0 desactiva los reintentos', async () => {
    const { fetch, calls } = scriptedFetch([res(429, { error: 'RATE_LIMITED', message: 'x' }, { 'Retry-After': '1' })]);
    const c = new Tikkedo({ apiKey: 'tk_test_abc', fetch, maxRetries: 0 });
    await expect(c.status.summary()).rejects.toBeInstanceOf(RateLimitError);
    expect(calls).toHaveLength(1);
  });
});

describe('utilidades', () => {
  it('parseRetryAfter acepta segundos y fecha HTTP', () => {
    vi.setSystemTime(new Date('2026-11-27T10:00:00Z'));
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter('Fri, 27 Nov 2026 10:00:05 GMT')).toBe(5000);
    expect(parseRetryAfter('basura')).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });

  it('backoffMs crece y se limita a 8 s, con jitter de hasta -50 %', () => {
    vi.spyOn(Math, 'random').mockReturnValue(1);
    expect([0, 1, 2, 3, 4, 10].map(backoffMs)).toEqual([500, 1000, 2000, 4000, 8000, 8000]);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(backoffMs(0)).toBe(250);
  });
});
