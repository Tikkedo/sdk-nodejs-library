# @tikkedo/node

SDK oficial de [Tikkedo](https://docs.tikkedo.com) para Node.js y TypeScript. Emite facturas, boletas, notas de crédito, notas de débito, guías de remisión y comprobantes de retención y de percepción electrónicos en SUNAT (Perú), consulta su estado y descarga el XML, el CDR y el PDF.

- Sin dependencias en tiempo de ejecución: usa el `fetch` de Node.js 18 o superior.
- Tipos generados desde la especificación OpenAPI de la API.
- Idempotencia automática, reintentos seguros, paginación con `for await` y verificación de firmas de webhooks.
- Builds ESM y CommonJS.

Documentación completa de la API: https://docs.tikkedo.com

## Instalación

Este paquete **todavía no está publicado en npm**: si aparece ahí uno con este nombre antes de que esta nota desaparezca, no es nuestro. Mientras tanto, instálalo desde GitHub:

```bash
git clone https://github.com/Tikkedo/sdk-nodejs-library.git
(cd sdk-nodejs-library && npx -y pnpm@10.12.1 install --frozen-lockfile && npx -y pnpm@10.12.1 build)
npm install ./sdk-nodejs-library
```

Requiere Node.js 18 o superior.

## Inicio rápido: emitir una factura

```ts
import { Tikkedo } from '@tikkedo/node';

const tikkedo = new Tikkedo({ apiKey: process.env.TIKKEDO_API_KEY });

const factura = await tikkedo.documents.create(
  {
    documentType: '01',
    series: 'F001',
    currency: 'PEN',
    customer: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
    items: [{ description: 'Servicio de soporte', quantity: 1, unitPrice: 118.0, taxCode: '10' }],
  },
  { idempotencyKey: 'pedido-1042' },
);

console.log(factura.number, factura.status); // F001-1 accepted
```

Si no se indica `apiKey`, el cliente lee la variable de entorno `TIKKEDO_API_KEY`.

`create` espera unos segundos la respuesta de SUNAT. El comprobante vuelve en un estado final (`accepted`, `rejected`, `awaiting_summary`…) o en `pending` si SUNAT aún no respondió; en ambos casos ya existe y tiene número. Para recibir el resultado de un `pending`, usa [webhooks](#webhooks) o `tikkedo.documents.retrieve(id)`. Con `{ respondAsync: true }` la API responde apenas encola el comprobante, sin esperar a SUNAT.

## Boleta

```ts
const boleta = await tikkedo.documents.create(
  {
    documentType: '03',
    series: 'B001',
    customer: { documentType: '1', documentNumber: '12345678', name: 'Juan Pérez Quispe' },
    items: [
      { description: 'Café americano', quantity: 3, unitPrice: 12.5 },
      { description: 'Libro: Historia del Perú', quantity: 1, unitPrice: 45.0, taxCode: '20' },
    ],
  },
  { idempotencyKey: 'ticket-caja-2-000981' },
);
// boleta.status === 'awaiting_summary': viaja a SUNAT en el resumen diario.
```

## Descuentos y recargo al consumo

```ts
const factura = await tikkedo.documents.create(
  {
    documentType: '01',
    series: 'F001',
    customer: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
    items: [
      { description: 'Menú ejecutivo', quantity: 3, unitPrice: 118, discount: { percent: 10 } },
      { description: 'Libro de recetas', quantity: 1, unitPrice: 50, taxCode: '20' },
    ],
    discount: { percent: 5 }, // toda la venta
    consumptionCharge: { percent: 10 }, // restaurantes y hoteles
  },
  { idempotencyKey: 'pedido-1050' },
);
// factura.totals: { taxed: 256.5, exonerated: 47.5, unaffected: 0, igv: 46.17, discount: 46, charge: 30.4, total: 380.57 }
```

Cada ajuste lleva `amount` o `percent`. El `amount` de un descuento va con IGV si los precios son `unitPrice` y sin IGV si son `unitValue`; el recargo nunca lleva IGV. Ver [Descuentos y recargo](https://docs.tikkedo.com/emitir/descuentos-y-recargo/).

## Nota de crédito

```ts
const nota = await tikkedo.documents.create(
  {
    documentType: '07',
    series: 'FC01',
    reference: { documentType: '01', number: 'F001-128' },
    reasonCode: '01', // Catálogo 09: anulación de la operación
    customer: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
    items: [{ description: 'Servicio de soporte', quantity: 1, unitPrice: 118.0, taxCode: '10' }],
  },
  { idempotencyKey: 'anulacion-pedido-1042' },
);
```

Si el comprobante se emitió con Tikkedo, `reference.lines` toma sus líneas, descuentos y recargo, en vez de `items`:

```ts
const { items } = await tikkedo.documents.retrieve(factura.id); // items[].line

await tikkedo.documents.create(
  {
    documentType: '07',
    series: 'FC01',
    reference: { documentType: '01', number: factura.number, lines: [{ line: items[0]!.line, quantity: 1 }] }, // o lines: 'all'
    reasonCode: '07',
    customer: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
  },
  { idempotencyKey: 'devolucion-pedido-1050' },
);
```

La nota de débito es igual, con `documentType: '08'` y un `reasonCode` del catálogo 10.

## Guía de remisión

```ts
const guia = await tikkedo.despatches.create(
  {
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
  },
  { idempotencyKey: 'despacho-5531' },
);
```

En sandbox las guías no se envían a SUNAT y terminan en `validated`.

## Comprobantes de retención y de percepción

Los montos retenidos o percibidos no se envían: los calcula la API.

```ts
const retencion = await tikkedo.retentions.create(
  {
    series: 'R001',
    supplier: { documentType: '6', documentNumber: '20123456789', name: 'Comercial Andina SAC' },
    items: [
      { documentType: '01', number: 'F001-128', issueDate: '2026-11-27', total: '1180.00', payment: { number: 1, amount: '1180.00', date: '2026-11-27' } },
    ],
  },
  { idempotencyKey: 'pago-3310' },
);
console.log(retencion.totals); // { retained: 35.4, paid: 1144.6 }

const percepcion = await tikkedo.perceptions.create(
  {
    series: 'P001',
    customer: { documentType: '1', documentNumber: '45678912', name: 'Juan Pérez' },
    items: [
      { documentType: '03', number: 'B001-9', issueDate: '2026-11-27', total: '1180.00', payment: { number: 1, amount: '1180.00', date: '2026-11-27' } },
    ],
  },
  { idempotencyKey: 'cobro-8120' },
);
console.log(percepcion.totals); // { perceived: 23.6, collected: 1203.6 }

// Reversión ante SUNAT, cuando el comprobante está aceptado.
await tikkedo.retentions.void(retencion.id, { reason: 'Error en el proveedor' });
// Mientras no se envíe a SUNAT (void.status 'requested'), se puede cancelar.
await tikkedo.retentions.cancelVoid(retencion.id);
```

Ver [Comprobante de retención](https://docs.tikkedo.com/emitir/comprobante-de-retencion/) y [Comprobante de percepción](https://docs.tikkedo.com/emitir/comprobante-de-percepcion/).

## Consultar, anular y descargar archivos

```ts
import fs from 'node:fs';

const doc = await tikkedo.documents.retrieve('b1e4c0d2-5c7a-4f1e-9a43-2f6d8e1c7a90');

const xml = await tikkedo.documents.xml(doc.id); // string
const cdr = await tikkedo.documents.cdr(doc.id); // Buffer (ZIP)
const pdf = await tikkedo.documents.pdf(doc.id, { format: 'ticket' }); // Buffer; 'a4' por defecto

await fs.promises.writeFile(`${doc.number}.pdf`, pdf);

// Baja ante SUNAT; el resultado llega con los eventos document.voided o document.void_rejected.
const anulado = await tikkedo.documents.void(doc.id, { reason: 'Error en el RUC del cliente' });
console.log(anulado.void?.status); // requested
```

Las guías tienen `retrieve`, `list`, `xml`, `cdr` y `pdf` (solo A4). Las retenciones y percepciones tienen los mismos métodos que `documents`. Además:

```ts
await tikkedo.series.list({ issuerRuc: '20123456789' });
await tikkedo.series.setLastNumber({ issuerRuc: '20123456789', series: 'F001', lastNumber: 1500 });
await tikkedo.status.summary(); // estado de SUNAT y de la API
```

## Consultas: RUC, tipo de cambio y ubigeos

Datos públicos, con llave `tk_test_` o `tk_live_`. Son de solo lectura y el SDK los reintenta.

```ts
const ruc = await tikkedo.lookups.ruc('20100047218');
console.log(ruc.name, ruc.taxpayerStatus, ruc.domicileCondition); // BANCO DE CREDITO DEL PERU ACTIVO HABIDO

const tc = await tikkedo.lookups.exchangeRate({ date: '2026-11-27' }); // sin date: hoy en Lima
console.log(tc.buy, tc.sell, tc.publishedDate); // texto con 3 decimales: '3.470' '3.484'

const { data } = await tikkedo.lookups.ubigeos({ q: 'lince', limit: 5 });
const lince = await tikkedo.lookups.ubigeo('150116');
```

Si no existe, `NotFoundError` con `code` `RUC_NOT_FOUND`, `EXCHANGE_RATE_NOT_FOUND` o `UBIGEO_NOT_FOUND`. Si el servicio de consultas no responde, `ApiError` con `code` `LOOKUP_UNAVAILABLE`: reintenta en unos segundos.

## Paginación

`list` devuelve una página con `await`, o recorre todas las páginas con `for await`:

```ts
const pagina = await tikkedo.documents.list({ limit: 50, status: 'accepted' });
console.log(pagina.data.length, pagina.hasMore, pagina.nextCursor);

for await (const doc of tikkedo.documents.list({ documentType: '07,08', issueDateFrom: '2026-11-01' })) {
  console.log(doc.number, doc.status);
}
```

El iterador envía el `nextCursor` de cada página en `startingAfter` hasta que `hasMore` sea `false`.

## Errores

Todos los errores heredan de `TikkedoError` y traen `status`, `code` (el código estable de la API), `message`, `details` (campos inválidos en `VALIDATION_ERROR`) y `requestId` cuando la API lo envía.

| Clase | Cuándo |
|---|---|
| `ValidationError` | 422: `VALIDATION_ERROR`, `SIMULATION_NOT_ALLOWED`, `INVALID_IDEMPOTENCY_KEY`, `ISSUER_REQUIRED`, `UNKNOWN_ISSUER`, `INVALID_CURSOR`, `VOID_DEADLINE_PASSED`, `HTTPS_REQUIRED` |
| `AuthenticationError` | 401 `UNAUTHORIZED` |
| `PermissionError` | 403 `PRODUCTION_NOT_ENABLED` |
| `NotFoundError` | 404 `NOT_FOUND`, `NOT_AVAILABLE` |
| `ConflictError` | 409 `IDEMPOTENCY_KEY_REUSED`, `NUMBER_IN_USE`, `VOID_IN_PROGRESS`, `ALREADY_VOIDED`, `NOT_VOIDABLE`, `VOID_ALREADY_SENT`, `NO_PENDING_VOID` |
| `RateLimitError` | 429 `RATE_LIMITED`; `retryAfter` en segundos |
| `ApiError` | 5xx: `INTERNAL_ERROR`, `PDF_UNAVAILABLE` |
| `ConnectionError` | Sin respuesta: corte de red o tiempo de espera agotado |
| `TikkedoError` | Otros 4xx (400 `INVALID_JSON`, 413, 415) |

```ts
import { ValidationError, ConflictError } from '@tikkedo/node';

try {
  await tikkedo.documents.create(body, { idempotencyKey: 'pedido-1042' });
} catch (error) {
  if (error instanceof ValidationError) {
    for (const d of error.details) console.error(d.field, d.message);
  } else if (error instanceof ConflictError && error.code === 'NUMBER_IN_USE') {
    // Fija el correlativo con tikkedo.series.setLastNumber(...) y reintenta.
  } else {
    throw error;
  }
}
```

Que SUNAT rechace un comprobante no es un error HTTP: `create` responde con `status: 'rejected'` y el código de SUNAT en `sunat.code`.

## Idempotencia y reintentos

`create` de `documents`, `despatches`, `retentions` y `perceptions` siempre envían `Idempotency-Key`. Si no se indica `idempotencyKey`, el SDK genera un UUID y lo reutiliza, con el mismo cuerpo byte a byte, en cada reintento automático de esa llamada.

Ese UUID solo protege los reintentos del SDK. Para que un reintento de tu sistema (por ejemplo, tras reiniciar un proceso) no emita dos veces, usa una llave que identifique la venta: el id del pedido o del ticket de caja (`pedido-1042`), y una llave distinta para cada comprobante de la misma venta. Ver [Idempotencia](https://docs.tikkedo.com/conceptos/idempotencia/).

El SDK reintenta (por defecto 2 veces, con espera exponencial y *jitter*):

- `429`, esperando lo que indica `Retry-After` (hasta 60 s);
- cortes de red, tiempos de espera y `5xx`, solo cuando repetir es seguro: consultas, descargas, `DELETE`, `series.setLastNumber` y las emisiones (que llevan `Idempotency-Key`).

`void` (de `documents`, `retentions` y `perceptions`) y `webhookEndpoints.create` no se reintentan ante cortes de red ni `5xx`, para no duplicar la operación. Los demás `4xx` nunca se reintentan.

```ts
const tikkedo = new Tikkedo({
  apiKey: process.env.TIKKEDO_API_KEY,
  timeoutMs: 60_000, // por intento; la emisión espera a SUNAT dentro de la petición
  maxRetries: 2,
});
```

## Webhooks

Registra un endpoint y guarda su `secret` (solo se devuelve al crearlo):

```ts
const endpoint = await tikkedo.webhookEndpoints.create({
  url: 'https://erp.example.com/webhooks/tikkedo',
  events: ['document.*'],
});
console.log(endpoint.secret); // whsec_…
```

Verifica la firma de cada entrega con el cuerpo **crudo**. Con Express, usa `express.raw` en la ruta del webhook:

```ts
import express from 'express';
import { Tikkedo, type WebhookEvent } from '@tikkedo/node';

const app = express();

app.post('/webhooks/tikkedo', express.raw({ type: 'application/json' }), (req, res) => {
  let event: WebhookEvent;
  try {
    event = Tikkedo.webhooks.constructEvent(
      req.body, // Buffer sin parsear
      req.get('X-Tikkedo-Signature'),
      process.env.TIKKEDO_WEBHOOK_SECRET!,
    );
  } catch {
    return res.status(400).send('firma inválida');
  }

  // La entrega es "al menos una vez": descarta duplicados por event.id.
  if (event.type === 'document.accepted') {
    // ...
  }
  res.sendStatus(200);
});
```

`Tikkedo.webhooks.verify(rawBody, header, secret, { toleranceSec })` devuelve `true` o `false` sin parsear el cuerpo. La tolerancia por defecto es de 300 segundos. Para probar tu endpoint, `Tikkedo.webhooks.sign(body, secret)` genera una cabecera válida. Ver [Verificar la firma](https://docs.tikkedo.com/webhooks/verificar-firma/).

## Tipos de TypeScript

Todos los cuerpos y respuestas están tipados:

```ts
import type { Document, DocumentCreateParams, DocumentStatus, Despatch, WebhookEvent } from '@tikkedo/node';
```

También se exportan `components`, `operations` y `paths`, generados con `openapi-typescript` desde la especificación de la API.

## Sandbox y producción

El ambiente lo define la llave:

| Llave | Ambiente |
|---|---|
| `tk_test_…` | Sandbox: los comprobantes van a la beta de SUNAT y no tienen valor fiscal. |
| `tk_live_…` | Producción: los comprobantes son reales ante SUNAT. |

Hoy la emisión con llaves `tk_live_` responde `403 PRODUCTION_NOT_ENABLED` (`PermissionError`). Desarrolla y prueba siempre con una llave `tk_test_`. Ver [Sandbox](https://docs.tikkedo.com/sandbox/).

## Licencia

[MIT](./LICENSE)
