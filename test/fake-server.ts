import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Petición recibida por el servidor falso. */
export interface Recorded {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingMessage['headers'];
  body: string;
}

export type Handler = (req: Recorded, res: ServerResponse) => void;

/** Servidor HTTP local (sin red externa) que responde con el handler de la ruta `METHOD /path`. */
export async function startFakeApi(routes: Record<string, Handler | Handler[]>) {
  const requests: Recorded[] = [];
  const counters = new Map<string, number>();
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const recorded: Recorded = {
        method: req.method ?? 'GET',
        path: url.pathname,
        query: url.searchParams,
        headers: req.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      };
      requests.push(recorded);
      const key = `${recorded.method} ${recorded.path}`;
      const route = routes[key];
      if (!route) return json(res, 404, { error: 'NOT_FOUND', message: `sin ruta ${key}` });
      // Un arreglo de handlers responde en orden: el primer intento, el segundo…, y repite el último.
      const n = counters.get(key) ?? 0;
      counters.set(key, n + 1);
      const handler = Array.isArray(route) ? route[Math.min(n, route.length - 1)]! : route;
      handler(recorded, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        // Node 18 no cierra solo las conexiones keep-alive inactivas y close() esperaría ~5 s.
        server.closeAllConnections();
      }),
  };
}

export function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

export const DOC_ID = 'b1e4c0d2-5c7a-4f1e-9a43-2f6d8e1c7a90';

export function fakeDocument(overrides: Record<string, unknown> = {}) {
  return {
    id: DOC_ID,
    object: 'document',
    documentType: '01',
    number: 'F001-1',
    status: 'accepted',
    environment: 'sandbox',
    issuer: { ruc: '20123456789' },
    issueDate: '2026-11-27',
    currency: 'PEN',
    customer: { documentNumber: '20123456789', name: 'Comercial Andina SAC' },
    igv: { regime: 'general', rate: '18.00' },
    totals: { taxed: 100, exonerated: 0, unaffected: 0, igv: 18, discount: 0, charge: 0, total: 118 },
    amountInWords: 'CIENTO DIECIOCHO CON 00/100 SOLES',
    sunat: { endpoint: 'beta', code: '0', message: 'aceptada', ruleFindings: [], validationErrors: [] },
    hash: 'abc=',
    links: { xml: `/v1/documents/${DOC_ID}/xml`, cdr: `/v1/documents/${DOC_ID}/cdr`, pdf: `/v1/documents/${DOC_ID}/pdf` },
    void: null,
    createdAt: '2026-11-27T10:00:00Z',
    updatedAt: '2026-11-27T10:00:02Z',
    ...overrides,
  };
}
