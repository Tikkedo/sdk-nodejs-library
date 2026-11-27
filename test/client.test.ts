import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tikkedo, TikkedoError, VERSION } from '../src/index.js';
import pkg from '../package.json' with { type: 'json' };

afterEach(() => vi.unstubAllEnvs());

describe('Tikkedo', () => {
  it('sin llave lanza un error claro', () => {
    vi.stubEnv('TIKKEDO_API_KEY', '');
    expect(() => new Tikkedo()).toThrow(TikkedoError);
    expect(() => new Tikkedo()).toThrow(/TIKKEDO_API_KEY/);
  });

  it('lee TIKKEDO_API_KEY y usa la URL por defecto', async () => {
    vi.stubEnv('TIKKEDO_API_KEY', 'tk_test_env');
    const fetch = vi.fn(async () => new Response('{"services":[],"lastCheckAt":null,"incidents":[]}', { status: 200 }));
    await new Tikkedo({ fetch: fetch as unknown as typeof globalThis.fetch }).status.summary();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.tikkedo.com/status/v1/summary');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tk_test_env');
  });

  it('acepta baseUrl con barra final', async () => {
    const fetch = vi.fn(async () => new Response('{"data":[]}', { status: 200 }));
    await new Tikkedo({ apiKey: 'k', baseUrl: 'http://localhost:8090/', fetch: fetch as unknown as typeof globalThis.fetch }).webhookEndpoints.list();
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('http://localhost:8090/v1/webhook-endpoints');
  });

  it('VERSION coincide con package.json', () => {
    expect(VERSION).toBe(pkg.version);
  });
});
