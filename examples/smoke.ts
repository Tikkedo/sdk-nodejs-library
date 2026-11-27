// Prueba de humo de solo lectura contra una API real (local o sandbox). No crea comprobantes.
// Uso: TIKKEDO_API_KEY=tk_test_… TIKKEDO_BASE_URL=http://localhost:8090 pnpm smoke
import { Tikkedo } from '../src/index.js';

const tikkedo = new Tikkedo({ baseUrl: process.env.TIKKEDO_BASE_URL ?? 'https://api.tikkedo.com' });

const page = await tikkedo.documents.list({ limit: 3 });
console.log(`documents.list: ${page.data.length} en la página, hasMore=${page.hasMore}`);
for (const doc of page.data) console.log(`  ${doc.number} ${doc.status} ${doc.environment}`);

const summary = await tikkedo.status.summary();
console.log(`status.summary: ${summary.services.map((s) => `${s.id}=${s.state}`).join(', ')}; incidentes=${summary.incidents.length}`);
