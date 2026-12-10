import { createHmac, timingSafeEqual } from 'node:crypto';
import { WebhookSignatureError } from './errors.js';
import type { WebhookEvent } from './types.js';

/** Opciones de verificación de la firma. */
export interface VerifyOptions {
  /** Diferencia máxima, en segundos, entre `t` y la hora actual. Por defecto 300 (5 minutos), como en la documentación. */
  toleranceSec?: number;
  /** Hora actual en segundos Unix; solo para pruebas. */
  now?: number;
}

const DEFAULT_TOLERANCE_SEC = 300;

/**
 * Comprueba la cabecera `X-Tikkedo-Signature` (`t=<unix>,v1=<hex>`), donde
 * v1 = HMAC-SHA256(secreto, "<t>.<cuerpo>"), según https://docs.tikkedo.com/webhooks/verify-signature/.
 *
 * @param rawBody Cuerpo crudo de la petición, byte por byte. Un JSON re-serializado no coincide.
 * @param signatureHeader Valor de `X-Tikkedo-Signature`.
 * @param secret Secreto del endpoint (`whsec_…`), usado tal cual.
 * @returns `true` solo si la firma coincide (comparación en tiempo constante) y `t` está dentro de la tolerancia.
 */
function verify(
  rawBody: string | Uint8Array,
  signatureHeader: string | null | undefined,
  secret: string,
  options: VerifyOptions = {},
): boolean {
  const parts = new Map<string, string>();
  for (const part of String(signatureHeader ?? '').split(',')) {
    const i = part.indexOf('=');
    if (i > 0) parts.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  const t = parts.get('t') ?? '';
  const v1 = parts.get('v1') ?? '';
  if (!/^\d+$/.test(t) || !/^[0-9a-f]+$/i.test(v1)) return false;

  const timestamp = Number(t);
  const now = options.now ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - timestamp) > (options.toleranceSec ?? DEFAULT_TOLERANCE_SEC)) return false;

  const expected = createHmac('sha256', secret).update(`${t}.`).update(rawBody).digest();
  const received = Buffer.from(v1, 'hex');
  return received.length === expected.length && timingSafeEqual(expected, received);
}

/**
 * Verifica la firma y devuelve el evento ya parseado.
 * @throws WebhookSignatureError si la firma no es válida o está vencida.
 */
function constructEvent(
  rawBody: string | Uint8Array,
  signatureHeader: string | null | undefined,
  secret: string,
  options: VerifyOptions = {},
): WebhookEvent {
  if (!verify(rawBody, signatureHeader, secret, options)) {
    throw new WebhookSignatureError('Firma de webhook inválida o vencida', { code: 'INVALID_SIGNATURE' });
  }
  const text = typeof rawBody === 'string' ? rawBody : Buffer.from(rawBody).toString('utf8');
  return JSON.parse(text) as WebhookEvent;
}

/**
 * Firma un cuerpo como lo hace Tikkedo. Sirve para probar tu endpoint sin esperar una entrega real.
 * @returns El valor para la cabecera `X-Tikkedo-Signature`.
 */
function sign(rawBody: string | Uint8Array, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const v1 = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
  return `t=${timestamp},v1=${v1}`;
}

/** Utilidades de webhooks; no necesitan llave de API. */
export const webhooks = { verify, constructEvent, sign };
