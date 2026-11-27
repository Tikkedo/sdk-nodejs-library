# AGENTS.md

Guía para personas y agentes que trabajan en `@tikkedo/node`.

## Convenciones

- Código, identificadores y nombres de archivo en inglés. Comentarios, TSDoc, mensajes de error y README en español.
- Cero dependencias en tiempo de ejecución. Solo APIs de Node.js 18+ (`fetch`, `node:crypto`).
- TypeScript estricto (`strict`, `noUncheckedIndexedAccess`). Nada de `any` en el código publicado.
- Commits con Conventional Commits (`feat:`, `fix:`, `docs:`…).

## Estructura

```
openapi.yaml               Copia de la especificación de la API (fuente de los tipos)
src/generated/openapi.ts   Tipos generados: no editar a mano
src/types.ts               Alias legibles sobre los tipos generados
src/core.ts                fetch, reintentos, backoff, timeout y mapeo de errores
src/errors.ts              Jerarquía de errores
src/pagination.ts          PageList: await = una página, for await = todas
src/resources/*.ts         Un archivo por recurso de la API
src/webhooks.ts            Firma HMAC de webhooks
test/                      vitest + servidor HTTP local (node:http), sin red externa
examples/smoke.ts          Prueba de humo de solo lectura contra una API real
```

## Regenerar los tipos

Cuando cambie la especificación de la API:

```bash
cp ../../app/app-nodejs-web-docs/public/openapi.yaml openapi.yaml   # o descárgala de https://docs.tikkedo.com/openapi.yaml
pnpm generate                                                       # openapi-typescript → src/generated/openapi.ts
pnpm typecheck && pnpm test
```

Si aparece un endpoint nuevo: agrega su alias en `src/types.ts`, el método en el recurso que corresponda, su prueba en `test/` y la entrada en `CHANGELOG.md` y `README.md`.

## Reglas que no se deben romper

- La `Idempotency-Key` de una emisión se fija una sola vez por llamada y el cuerpo se serializa una sola vez: los reintentos reenvían exactamente lo mismo.
- Solo se reintentan cortes de red y `5xx` en peticiones marcadas `retryable` (no duplican nada). `429` se reintenta siempre. Los demás `4xx`, nunca.
- La verificación de webhooks usa `timingSafeEqual` y el cuerpo crudo.
- `VERSION` en `src/version.ts` debe ser igual a `version` en `package.json` (lo comprueba una prueba).

## Comandos

```bash
pnpm install
pnpm typecheck
pnpm test            # o pnpm test:coverage
pnpm build           # tsup → dist/ (ESM + CJS + .d.ts)
TIKKEDO_API_KEY=tk_test_… TIKKEDO_BASE_URL=http://localhost:8090 pnpm smoke
```
