import { describe, expect, it } from 'vitest';
import { Tikkedo, WebhookSignatureError, webhooks } from '../src/index.js';

// Vector calculado según docs.tikkedo.com/webhooks/verify-signature: HMAC-SHA256(secreto, "<t>.<cuerpo>") en hex.
const SECRET = 'whsec_test_secret';
const T = 1795662016;
const BODY =
  '{"id":"evt_01","type":"document.accepted","created":"2026-11-27T10:00:00Z","environment":"sandbox","data":{"documentId":"b1e4c0d2-5c7a-4f1e-9a43-2f6d8e1c7a90","ruc":"20123456789","kind":"sale-document","number":"F001-1","status":"accepted","sunat":{"code":"0","message":"aceptada"},"hash":null}}';
const V1 = 'cd26d52070939c725ee15717c1e12aa091dc3f6f0175288811897b09973f95d8';
const HEADER = `t=${T},v1=${V1}`;

describe('webhooks.verify', () => {
  it('acepta el vector de la documentación (string y Buffer)', () => {
    expect(webhooks.verify(BODY, HEADER, SECRET, { now: T })).toBe(true);
    expect(webhooks.verify(Buffer.from(BODY), HEADER, SECRET, { now: T + 300 })).toBe(true);
    expect(Tikkedo.webhooks.verify(BODY, ` t=${T} , v1=${V1} `, SECRET, { now: T })).toBe(true);
  });

  it('rechaza cuerpo alterado, otro secreto o v1 alterado', () => {
    expect(webhooks.verify(BODY.replace('F001-1', 'F001-2'), HEADER, SECRET, { now: T })).toBe(false);
    expect(webhooks.verify(JSON.stringify(JSON.parse(BODY), null, 1), HEADER, SECRET, { now: T })).toBe(false);
    expect(webhooks.verify(BODY, HEADER, 'whsec_otro', { now: T })).toBe(false);
    expect(webhooks.verify(BODY, `t=${T},v1=${V1.slice(0, -1)}0`, SECRET, { now: T })).toBe(false);
    expect(webhooks.verify(BODY, `t=${T},v1=${V1.slice(0, 10)}`, SECRET, { now: T })).toBe(false);
  });

  it('rechaza firmas fuera de la tolerancia (replay) y respeta toleranceSec', () => {
    expect(webhooks.verify(BODY, HEADER, SECRET, { now: T + 301 })).toBe(false);
    expect(webhooks.verify(BODY, HEADER, SECRET, { now: T - 301 })).toBe(false);
    expect(webhooks.verify(BODY, HEADER, SECRET, { now: T + 600, toleranceSec: 600 })).toBe(true);
  });

  it('rechaza cabeceras ausentes o mal formadas', () => {
    for (const h of [undefined, null, '', 'v1=' + V1, `t=${T}`, `t=abc,v1=${V1}`, `t=${T},v1=zz`]) {
      expect(webhooks.verify(BODY, h, SECRET, { now: T })).toBe(false);
    }
  });

  it('sign produce la misma firma que el vector', () => {
    expect(webhooks.sign(BODY, SECRET, T)).toBe(HEADER);
    const header = webhooks.sign(BODY, SECRET);
    expect(webhooks.verify(BODY, header, SECRET)).toBe(true);
  });
});

describe('webhooks.constructEvent', () => {
  it('devuelve el evento parseado', () => {
    const event = webhooks.constructEvent(Buffer.from(BODY), HEADER, SECRET, { now: T });
    expect(event.type).toBe('document.accepted');
    expect(event.id).toBe('evt_01');
  });

  it('lanza WebhookSignatureError si la firma no es válida', () => {
    expect(() => webhooks.constructEvent(BODY, HEADER, SECRET, { now: T + 1000 })).toThrow(WebhookSignatureError);
  });
});
