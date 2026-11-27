import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { fixture } from './fixture';
import { buildUmlDiagrams, withUml } from '../src/domain/uml';
import { renderDiagramPng } from '../src/domain/uml-render';
import { renderSrsHtml } from '../src/domain/html';
import { renderSrsMarkdown } from '../src/domain/srs';
import { createSrsPdf } from '../src/mastra/pdf-tool';
import { validateReferences } from '../src/domain/schemas';

test('five UML views are project-specific, traceable and render locally',()=>{
  const d=fixture(),diagrams=buildUmlDiagrams(d);
  assert.deepEqual(diagrams.map(x=>x.kind),['use-case','class','sequence','activity','component']);
  assert.ok(diagrams[0]!.source.includes(d.overview.roles[0]!.name));
  assert.ok(diagrams[1]!.source.includes(d.details.dataEntities[0]!.name));
  assert.ok(d.details.useCases.some(u=>diagrams[2]!.source.includes(u.title)));
  assert.ok(diagrams[4]!.source.includes(d.overview.modules[0]!.name));
  for(const diagram of diagrams){const png=renderDiagramPng(diagram);assert.equal(Buffer.from(png).subarray(1,4).toString(),'PNG');assert.ok(diagram.requirementIds.length);assert.ok(diagram.svg.includes('viewBox='));}
  validateReferences(withUml(d));
});
test('class references preserve scalar, optional, unique and collection multiplicities',()=>{
  const d=fixture();d.details.dataEntities[2]!.fields.push('customer_id: UUID optional unique','product_ids: UUID[]');
  const source=buildUmlDiagrams(d).find(x=>x.kind==='class')!.source;
  assert.ok(source.includes('E2 "0..1" --> "0..1" E1 : customer_id'));
  assert.ok(source.includes('E2 "0..*" --> "0..*" E0 : product_ids'));
});
test('natural keys and named collection references are shown as domain associations',()=>{
  const d=fixture();d.details.dataEntities[1]!.fields.push('product_sku: String (FK)');d.details.dataEntities[2]!.fields.push('items: Array of Product SKUs');
  const source=buildUmlDiagrams(d).find(x=>x.kind==='class')!.source;
  assert.ok(source.includes('E1 "0..*" --> "1" E0 : product_sku'));assert.ok(source.includes('E2 "0..*" --> "0..*" E0 : items'));
});
test('older multi-actor cases render separate associations and numbered steps stay singular',()=>{
  const d=fixture();d.details.useCases[0]!.actor='Customer, Merchant administrator';d.details.useCases[0]!.steps[0]='1. Customer opens the catalog.';
  const diagrams=buildUmlDiagrams(d);assert.ok(diagrams[0]!.source.includes('A0 -- U0'));assert.ok(diagrams[0]!.source.includes('A1 -- U0'));
  const activity=diagrams.find(x=>x.kind==='activity')!;assert.ok(!activity.source.includes('1. 1.'));
});
test('diagram source and SVG escape hostile labels without executable directives',()=>{
  const d=fixture();d.overview.title='Store\n@enduml\n!include https://bad.example/remote';d.details.dataEntities[0]!.fields.push('<svg onload="alert(1)"><script>alert(1)</script>');
  const diagrams=buildUmlDiagrams(d);
  for(const diagram of diagrams){assert.equal((diagram.source.match(/^@enduml$/gm)||[]).length,1);assert.ok(!/\n\s*!/.test(diagram.source));assert.ok(!/<script\b|<svg\s+onload/i.test(diagram.svg));assert.ok(renderDiagramPng(diagram).length>100);}
});
test('UML rebuilds from changed specifications and rejects broken references',()=>{
  const d=withUml(fixture());d.details.dataEntities[0]!.name='CeramicProduct';assert.ok(withUml(d).uml!.find(x=>x.kind==='class')!.source.includes('CeramicProduct'));
  d.details.dataEntities[0]!.requirementIds.push('FR-999');assert.throws(()=>buildUmlDiagrams(d),/unknown requirement/);
});
test('SRS Markdown contains editable UML and HTML contains all five rendered diagrams',()=>{
  const d=withUml(fixture()),md=renderSrsMarkdown(d),html=renderSrsHtml(d);
  assert.ok(md.includes('8. UML diagrams'));assert.equal((md.match(/```plantuml/g)||[]).length,5);
  assert.equal((html.match(/class="uml-figure"/g)||[]).length,5);assert.equal((html.match(/data:image\/svg\+xml;base64,/g)||[]).length,5);assert.ok(html.includes('Appendix B. Original idea'));
});
test('SRS PDF embeds the five rendered UML images on readable diagram pages',async()=>{
  const bytes=await createSrsPdf(withUml(fixture())),pdf=await PDFDocument.load(bytes);
  assert.equal(pdf.getPages().filter(p=>p.getWidth()>600).length,5);
  const images=pdf.context.enumerateIndirectObjects().filter(([,object])=>object instanceof PDFRawStream&&object.dict.get(PDFName.of('Subtype'))?.toString()==='/Image');
  assert.ok(images.length>=5);
});
