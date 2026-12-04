import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { buildOpenApiDocument } from './document';

const OUTPUT = join(import.meta.dirname, '..', '..', 'openapi.json');

const document = await buildOpenApiDocument();
await writeFile(OUTPUT, `${JSON.stringify(document, null, 2)}\n`);
