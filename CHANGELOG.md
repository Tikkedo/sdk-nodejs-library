# Changelog

Todos los cambios relevantes de este paquete se documentan aquí. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado, [SemVer](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido

- Operaciones gratuitas (`items[].taxCode` 11 a 16, 21 y 31 a 37, solo facturas y sus notas) y `detraction` en facturas; `totals.free`, `totals.freeIgv` y `detraction` en la respuesta.
- `retentions.cancelVoid` y `perceptions.cancelVoid`: cancelan una reversión que aún no se envió a SUNAT. Errores `VOID_ALREADY_SENT` y `NO_PENDING_VOID` como `ConflictError`.
- Descuento por línea (`items[].discount`), descuento sobre toda la venta (`discount`) y recargo al consumo (`consumptionCharge`), en monto o en porcentaje; `totals.discount` y `totals.charge` en la respuesta.
- `reference.lines` en las notas de crédito: toma las líneas, descuentos y recargo de un comprobante emitido con Tikkedo. Con él, `items` no se envía.
- `items` (líneas numeradas) en `documents.retrieve` (tipo `DocumentDetail`).
- `simulate` al emitir y `simulation` en la respuesta (solo sandbox). Con una llave `tk_live_`, `SIMULATION_NOT_ALLOWED` llega como `ValidationError`.
- `documentType` y `establishmentCode` en las series.
- Tipos `Adjustment`, `DocumentDetail` y `DocumentLine`. `DocumentCreateParams.items` pasa a ser opcional.
- Comprobantes de retención (`retentions`) y de percepción (`perceptions`): `create`, `retrieve`, `list`, `void` (reversión), `xml`, `cdr` y `pdf` (A4 o ticket).
- Series `R` (retenciones) y `P` (percepciones), y valores `retention` y `perception` en `data.kind` de los webhooks.
- Error `RUC_NOT_VERIFIED` en los tipos, al sincronizar la especificación.
- Consultas (`lookups`): `ruc`, `exchangeRate`, `ubigeos` y `ubigeo`. Errores `RUC_NOT_FOUND`, `EXCHANGE_RATE_NOT_FOUND` y `UBIGEO_NOT_FOUND` como `NotFoundError`, y `LOOKUP_UNAVAILABLE` como `ApiError` (reintentable).
- Especificación OpenAPI sincronizada con la de la documentación (incluye el tag Consultas).
- `customer.email` (opcional) en `documents.create`: cuando SUNAT acepta el comprobante, Tikkedo le envía al cliente el PDF y el XML firmado.

## [0.1.0] - 2026-11-27

### Añadido

- Cliente `Tikkedo` con `apiKey` (o `TIKKEDO_API_KEY`), `baseUrl`, `timeoutMs`, `maxRetries` y `fetch` configurables.
- Comprobantes (`documents`): `create`, `retrieve`, `list` con paginación por cursor y `for await`, `void`, `xml`, `cdr` y `pdf` (A4 o ticket).
- Guías de remisión (`despatches`): `create`, `retrieve`, `list`, `xml`, `cdr` y `pdf`.
- Series (`series.list`, `series.setLastNumber`), endpoints de webhook (`create`, `list`, `disable`) y estado (`status.summary`).
- `Idempotency-Key` automática en las emisiones, reutilizada en cada reintento con el mismo cuerpo.
- Reintentos con backoff exponencial y jitter ante cortes de red, `429` (respeta `Retry-After`) y `5xx`, solo cuando repetir es seguro.
- Jerarquía de errores: `TikkedoError`, `ValidationError`, `AuthenticationError`, `PermissionError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `ApiError`, `ConnectionError` y `WebhookSignatureError`.
- Webhooks: `verify`, `constructEvent` y `sign` (HMAC-SHA256 con comparación en tiempo constante).
- Tipos generados desde la especificación OpenAPI 1.0.0 de la API.
