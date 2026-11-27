import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture';
import { validateReferences, modelNames, assertEcommerceContent } from '../src/domain/schemas';
import { recommendLifecycle } from '../src/domain/sdlc';
import { renderSrsMarkdown, renderTraceabilityCsv } from '../src/domain/srs';
import { renderStandaloneHtml } from '../src/domain/html';
import { createSrsPdf } from '../src/mastra/pdf-tool';
import { PDFDocument } from 'pdf-lib';

test('every functional requirement has valid assumption and scenario traceability', () => { validateReferences(fixture()); });
test('financial metrics and features are rejected while commerce operations and exclusions remain valid',()=>{
  for(const phrase of ['Revenue dashboard','Average order value is $85','Sales performance charts','Bank account integration','Retain tax records']) assert.throws(()=>assertEcommerceContent({features:[phrase]}),/out-of-domain/);
  assert.doesNotThrow(()=>assertEcommerceContent({features:['Order fulfillment counts','Stock levels and delivery status'],outOfScope:['Revenue dashboard'],idea:'A store without financial analysis'}));
  assert.doesNotThrow(()=>assertEcommerceContent({constraints:['The system SHALL NOT display revenue forecasts.','Banking is out of scope.']}));
  assert.doesNotThrow(()=>assertEcommerceContent({failureHandling:'Returns 403 for unauthorized access; masks monetary values and revenue charts per constraints.'}));
  assert.throws(()=>assertEcommerceContent({features:['No stock trading; show revenue dashboards.']}),/out-of-domain/);
});
test('missing references, duplicate IDs, untracked assumptions and uncovered features fail validation', () => {
  for (const change of [
    (d: ReturnType<typeof fixture>) => { d.details.userStories[0]!.requirementIds.push('FR-999'); },
    (d: ReturnType<typeof fixture>) => { d.functionalRequirements[1]!.id = d.functionalRequirements[0]!.id; },
    (d: ReturnType<typeof fixture>) => { d.functionalRequirements[0]!.assumptionIds = []; },
    (d: ReturnType<typeof fixture>) => { for(const x of [...d.details.userStories,...d.details.useCases]) x.requirementIds=x.requirementIds.filter(id=>id!=='FR-001'); },
    (d: ReturnType<typeof fixture>) => { d.overview.constraints.push('TBD'); },
  ]) { const d=fixture(); change(d); assert.throws(()=>validateReferences(d)); }
});
test('all five SDLC profiles can win and fit scores stay bounded', () => {
  const cases = [[3,4,5,3,3,5],[2,1,1,3,2,1],[5,5,3,4,5,2],[4,1,1,5,4,1],[3,2,3,3,4,4]];
  for(let i=0;i<cases.length;i++) {
    const o=fixture().overview; Object.values(o.factors).forEach((factor,j)=>{factor.rating=cases[i]![j]!;});
    const result=recommendLifecycle(o); assert.equal(result.selectedModel,modelNames[i]); assert.equal(result.ranking[0]!.score,100); assert.equal(result.ranking.length,5); assert.ok(result.ranking.every(r=>r.score>=0&&r.score<=100));
  }
});
test('SRS includes all requested sections, test criteria, provenance and traceability', () => {
  const d=fixture(), markdown=renderSrsMarkdown(d);
  for(const section of ['1. Introduction','2. Overall description','3. Specific requirements','4. User stories and use cases','5. Technical and operational specification','6. SDLC recommendation','7. Verification and traceability','Appendix A. Glossary','Appendix B. Original idea','Acceptance criteria:','A-001','FR-012','NFR-010']) assert.ok(markdown.includes(section),section);
  assert.ok(!/\bTBD\b|clarification question/i.test(markdown));
});
test('HTML escapes generated scripts and CSV neutralizes spreadsheet formulas', () => {
  const d=fixture(); d.overview.title='<script>alert(1)</script>'; d.functionalRequirements[0]!.title='=HYPERLINK("bad")';
  const html=renderStandaloneHtml(d.overview.title,renderSrsMarkdown(d)); assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;'));
  const csv=renderTraceabilityCsv(d); assert.ok(csv.includes("'=HYPERLINK")); assert.ok(csv.includes('""bad""'));
});
test('PDF exports a readable multipage SRS with embedded fonts', async () => {
  const d=fixture(), bytes=await createSrsPdf(d);
  assert.equal(Buffer.from(bytes).subarray(0,4).toString(),'%PDF'); const pdf=await PDFDocument.load(bytes); assert.ok(pdf.getPageCount()>4); assert.equal(pdf.getTitle(),d.overview.title);
});
