import { writeFile, mkdir } from 'node:fs/promises';
import { fixture } from '../tests/fixture';
import { renderSrsMarkdown } from '../src/domain/srs';
import { createSrsPdf } from '../src/mastra/pdf-tool';
await mkdir('.runtime/ecommerce-verification',{recursive:true});
const d=fixture();
await writeFile('.runtime/ecommerce-verification/layout-check.pdf',await createSrsPdf(d));
console.log('Wrote controlled-test PDF for visual inspection.');
