import 'dotenv/config';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { LmStudioClient } from './mastra/lm-studio';
import { generateProject } from './mastra/generation';
import { renderSrsMarkdown, renderTraceabilityCsv } from './domain/srs';
import { renderSrsHtml } from './domain/html';
import { createSrsPdf } from './mastra/pdf-tool';
import { writeUmlFiles } from './domain/uml-artifacts';

try {
  const args = process.argv.slice(2), command = args.shift();
  if (command === 'doctor') {
    const client = new LmStudioClient();
    console.log(`LM Studio connected. Chat model: ${await client.resolveModel()}`);
    console.log('Connectivity checked. Run npm run test:live to verify complete SRS generation.');
  } else if (command === 'analyse') {
    const fileIndex = args.indexOf('--file');
    const idea = fileIndex >= 0 ? await readFile(resolve(args[fileIndex + 1] || ''), 'utf8') : args.join(' ');
    const document = await generateProject(idea, { onProgress: p => { console.log(`[${p.stage}/${p.total}] ${p.label}`); } });
    const directory = resolve('artifacts/ecommerce', document.id); await mkdir(directory, { recursive: true });
    const markdown = renderSrsMarkdown(document);
    await writeFile(join(directory, 'srs.md'), markdown);
    await writeFile(join(directory, 'srs.json'), JSON.stringify(document, null, 2));
    await writeFile(join(directory, 'srs.html'), renderSrsHtml(document));
    await writeFile(join(directory, 'srs.pdf'), await createSrsPdf(document));
    await writeUmlFiles(directory,document.uml!);
    await writeFile(join(directory, 'traceability.csv'), renderTraceabilityCsv(document));
    console.log(`Generated ${document.overview.title}. SDLC: ${document.lifecycle.selectedModel}. Files: ${directory}`);
  } else throw new Error('Use doctor, or analyse "your e-commerce idea", or analyse --file examples/shopsphere.md.');
} catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
