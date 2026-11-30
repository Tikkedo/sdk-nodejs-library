// Alias legibles sobre los tipos generados desde openapi.yaml. No escribir tipos de la API a mano:
// si cambia el contrato, regenera con `pnpm generate` y ajusta solo estos alias.
import type { components, operations } from './generated/openapi.js';

type Schemas = components['schemas'];
type Json200<Op extends keyof operations> = operations[Op]['responses'] extends {
  200: { content: { 'application/json': infer T } };
}
  ? T
  : never;

/** Cuerpo de `POST /v1/documents` (factura 01, boleta 03, nota de crédito 07, nota de débito 08). */
export type DocumentCreateParams = Schemas['DocumentRequest'];
/** Comprobante tal como lo devuelve la API, con su estado actual. */
export type Document = Schemas['Document'];
/** Comprobante con sus líneas (`items`): solo lo devuelve `documents.retrieve`. */
export type DocumentDetail = Schemas['DocumentDetail'];
/** Línea de un comprobante emitido. `line` es el número que pide `reference.lines` en una nota de crédito. */
export type DocumentLine = Schemas['DocumentLine'];
/** Descuento o recargo: `amount` o `percent`, uno de los dos. */
export type Adjustment = Schemas['Adjustment'];
export type DocumentStatus = Schemas['DocumentStatus'];
/** Baja de un comprobante; `null` en `Document.void` si nunca se pidió. */
export type DocumentVoid = Schemas['DocumentVoid'];
/** Filtros de `GET /v1/documents`. `startingAfter` lo maneja el iterador de paginación. */
export type DocumentListParams = NonNullable<operations['listDocuments']['parameters']['query']>;
/** Cuerpo de `POST /v1/documents/{id}/void`. */
export type DocumentVoidParams = NonNullable<operations['voidDocument']['requestBody']>['content']['application/json'];

/** Cuerpo de `POST /v1/despatches` (guía remitente 09 o transportista 31). */
export type DespatchCreateParams = Schemas['DespatchRequest'];
export type Despatch = Schemas['Despatch'];
export type DespatchStatus = Schemas['DespatchStatus'];
export type DespatchListParams = NonNullable<operations['listDespatches']['parameters']['query']>;

/** Estado de un comprobante de retención o de percepción. */
export type AgentDocumentStatus = Schemas['AgentDocumentStatus'];

/** Cuerpo de `POST /v1/retentions` (comprobante de retención, 20). */
export type RetentionCreateParams = Schemas['RetentionRequest'];
export type Retention = Schemas['Retention'];
export type RetentionItem = Schemas['RetentionItem'];
export type RetentionListParams = NonNullable<operations['listRetentions']['parameters']['query']>;
/** Cuerpo de `POST /v1/retentions/{id}/void`. */
export type RetentionVoidParams = operations['voidRetention']['requestBody']['content']['application/json'];

/** Cuerpo de `POST /v1/perceptions` (comprobante de percepción, 40). */
export type PerceptionCreateParams = Schemas['PerceptionRequest'];
export type Perception = Schemas['Perception'];
export type PerceptionItem = Schemas['PerceptionItem'];
export type PerceptionListParams = NonNullable<operations['listPerceptions']['parameters']['query']>;
/** Cuerpo de `POST /v1/perceptions/{id}/void`. */
export type PerceptionVoidParams = operations['voidPerception']['requestBody']['content']['application/json'];

export type Series = Schemas['Series'];
export type SeriesListParams = operations['listSeries']['parameters']['query'];
export type SeriesSetLastNumberParams =
  operations['setSeriesLastNumber']['requestBody']['content']['application/json'];

export type WebhookEndpoint = Schemas['WebhookEndpoint'];
/** Respuesta de la creación: es la única vez que la API devuelve el `secret`. */
export type WebhookEndpointWithSecret = Schemas['WebhookEndpointWithSecret'];
export type WebhookEndpointCreateParams = Schemas['WebhookEndpointRequest'];

export type StatusSummary = Schemas['StatusSummary'];

/** Padrón RUC de SUNAT (`POST /v1/lookups/ruc`). */
export type RucInfo = Schemas['RucInfo'];
/** Tipo de cambio del dólar (`GET /v1/exchange-rate`). `buy` y `sell` son texto decimal con 3 decimales. */
export type ExchangeRate = Schemas['ExchangeRate'];
export type ExchangeRateParams = NonNullable<operations['getExchangeRate']['parameters']['query']>;
export type Ubigeo = Schemas['Ubigeo'];
export type UbigeoSearchParams = operations['searchUbigeos']['parameters']['query'];
/** Respuesta de `GET /v1/lookups/ubigeos` (sin paginación). */
export type UbigeoList = Json200<'searchUbigeos'>;

export type DocumentEvent = Schemas['DocumentEvent'];
export type SunatEvent = Schemas['SunatEvent'];
/** Evento que llega a un endpoint de webhook; discrimina por `type`. */
export type WebhookEvent = DocumentEvent | SunatEvent;

/** Cuerpo de error de la API (`{ error, message, details? }`). */
export type ApiErrorBody = Schemas['Error'];
export type ErrorDetail = NonNullable<ApiErrorBody['details']>[number];

/** Una página de un listado con cursor. */
export interface Page<T> {
  object: 'list';
  data: T[];
  hasMore: boolean;
  nextCursor: string | null;
}

/** Respuesta de `GET /v1/series` y `GET /v1/webhook-endpoints` (sin paginación). */
export type SeriesList = Json200<'listSeries'>;
export type WebhookEndpointList = Json200<'listWebhookEndpoints'>;

/** Formato del PDF de un comprobante. Las guías solo tienen A4. */
export type PdfFormat = 'a4' | 'ticket';

export type { components, operations, paths } from './generated/openapi.js';
