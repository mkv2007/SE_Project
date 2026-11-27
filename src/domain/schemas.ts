import { z } from 'zod';

const text = z.string().trim().min(3).max(800);
const list = z.array(text).min(1).max(16);
export const ideaSchema = z.string().trim().min(3, 'Describe your e-commerce idea in at least 3 characters.').max(6000, 'Keep your idea under 6,000 characters.');
export const modelNames = ['Agile', 'Waterfall', 'Spiral', 'V-Model', 'Incremental'] as const;
export const factorNames = ['complexity', 'uncertainty', 'changeFrequency', 'verificationNeed', 'scopeSize', 'deliveryUrgency'] as const;
const factor = z.object({ rating: z.number().int().min(1).max(5), reason: text });
export const overviewSchema = z.object({
  domain: z.literal('ecommerce'), title: text, overview: text, objectives: list,
  businessModel: text, productPerspective: text, scope: list, outOfScope: list,
  assumptions: z.array(z.object({ id: text, statement: text, rationale: text })).min(4).max(12),
  roles: z.array(z.object({ name: text, description: text, responsibilities: list, permissions: list })).min(3).max(8),
  modules: z.array(z.object({ name: text, purpose: text, features: list })).min(4).max(12),
  constraints: list, dependencies: list,
  factors: z.object({ complexity: factor, uncertainty: factor, changeFrequency: factor, verificationNeed: factor, scopeSize: factor, deliveryUrgency: factor }),
});
export const requirementSchema = z.object({
  id: z.string().regex(/^(FR|NFR)-[0-9]{3}$/), title: text, statement: text,
  module: text, priority: z.enum(['Must', 'Should', 'Could']), rationale: text,
  acceptanceCriteria: list, verification: text,
  origin: z.enum(['idea', 'assumption']), assumptionIds: z.array(z.string()),
});
export const functionalSchema = z.object({ requirements: z.array(requirementSchema).min(12).max(24) });
export const nonfunctionalSchema = z.object({ requirements: z.array(requirementSchema).min(8).max(14) });
export const detailsSchema = z.object({
  userStories: z.array(z.object({ id: text, role: text, action: text, benefit: text, requirementIds: list, acceptanceCriteria: list })).min(5).max(40),
  useCases: z.array(z.object({ id: text, title: text, actor: text, trigger: text, preconditions: list, steps: list, exceptions: list, postconditions: list, requirementIds: list })).min(4).max(7),
  dataEntities: z.array(z.object({ name: text, purpose: text, fields: list, retention: text, requirementIds: list })).min(4).max(10),
  interfaces: z.array(z.object({ name: text, type: z.enum(['user', 'software', 'hardware', 'communication']), description: text, inputs: list, outputs: list, failureHandling: text, requirementIds: list })).min(3).max(8),
  technicalRequirements: list, operationalRequirements: list,
  risks: z.array(z.object({ id: text, description: text, impact: z.enum(['low', 'medium', 'high']), mitigation: text, requirementIds: list })).min(3).max(7),
  releasePlan: z.array(z.object({ release: text, scope: list, exitCriteria: list })).min(2).max(4),
  glossary: z.array(z.object({ term: text, definition: text })).min(4).max(12),
});
export const lifecycleSchema = z.object({
  selectedModel: z.enum(modelNames), methodology: text,
  ranking: z.array(z.object({ model: z.enum(modelNames), score: z.number(), explanation: text })).length(5),
  justification: list,
  phases: z.array(z.object({ name: text, activities: list, roles: list, deliverables: list, exitCriteria: list })),
});
export const umlDiagramSchema = z.object({
  id: z.string().regex(/^[a-z][a-z-]{1,40}$/),
  kind: z.enum(['use-case', 'class', 'sequence', 'activity', 'component']),
  title: z.string().min(3).max(200), description: z.string().min(10).max(1600),
  requirementIds: z.array(z.string()).min(1).max(50),
  assumptions: z.array(z.string()).max(8),
  source: z.string().min(20).max(200000), svg: z.string().min(50).max(400000),
  width: z.number().int().positive().max(5000), height: z.number().int().positive().max(20000),
});
export type UmlDiagram = z.infer<typeof umlDiagramSchema>;
export const documentSchema = z.object({
  schemaVersion: z.literal(1), id: z.string().uuid(), idea: ideaSchema, createdAt: z.string(),
  provenance: z.object({ mode: z.literal('lm-studio'), model: text, stages: z.number().int() }),
  overview: overviewSchema, functionalRequirements: functionalSchema.shape.requirements,
  nonfunctionalRequirements: nonfunctionalSchema.shape.requirements, details: detailsSchema,
  lifecycle: lifecycleSchema,
  // Older saved projects are enriched automatically when opened.
  uml: z.array(umlDiagramSchema).length(5).optional(),
});
export type Overview = z.infer<typeof overviewSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
export type Details = z.infer<typeof detailsSchema>;
export type Lifecycle = z.infer<typeof lifecycleSchema>;
export type ProjectDocument = z.infer<typeof documentSchema>;
export type Progress = { stage: number; total: number; label: string; detail: string };
export const cleanStep = (step:string):string => step.replace(/^\s*(?:\d+[.)]\s*)+/, '').trim();

export function assertEcommerceContent(value: unknown): void {
  const forbidden = /\b(?:banking|bank accounts?|stock (?:market|trading)|investment portfolios?|loan origination|insurance underwriting|financial analys(?:is|es)|financial transactions?|cash flow|general ledger|revenue|average[- ]order[- ]value|sales[- ]performance|tax (?:records?|accounting)|fund transfers?|transaction analytics)\b/gi;
  const topics = new Set<string>();
  const visit = (item: unknown, key = ''): void => {
    if (key === 'outOfScope' || key === 'idea' || key === 'uml') return;
    if (typeof item === 'string') {
      for (const match of item.matchAll(forbidden)) {
        const before = item.slice(Math.max(0, match.index - 160), match.index);
        const after = item.slice(match.index + match[0].length, match.index + match[0].length + 80);
        // A negative constraint is valid; it is not a requested feature.
        const excluded = /\b(?:no|not|never|without|exclude(?:s|d)?|excluding|mask(?:s|ed|ing)?|omit(?:s|ted|ting)?|hid(?:e|es|den|ing)|redact(?:s|ed|ing)?|prohibit(?:s|ed|ing)?|disallow(?:s|ed|ing)?|outside scope|out of scope)\b[^.;!?]*$/i.test(before)
          || /^[^.;!?]{0,45}\b(?:excluded|out of scope|not supported)\b/i.test(after);
        if (!excluded) topics.add(match[0].toLowerCase());
      }
    } else if (Array.isArray(item)) item.forEach(value => visit(value, key));
    else if (item && typeof item === 'object') for (const [name, value] of Object.entries(item)) visit(value, name);
  };
  visit(value);
  if (topics.size) throw new Error(`Remove these out-of-domain financial topics: ${[...topics].join(', ')}. Specify catalog, stock, orders, fulfillment, returns and support only. Merchant dashboards may show operational counts, never monetary analytics or forecasting.`);
}

export function validateReferences(document: ProjectDocument): void {
  assertEcommerceContent(document);
  const all = [...document.functionalRequirements, ...document.nonfunctionalRequirements];
  const ids = new Set(all.map(r => r.id));
  if (ids.size !== all.length) throw new Error('Requirements contain duplicate IDs.');
  const assumptionIds = new Set(document.overview.assumptions.map(a => a.id));
  if (assumptionIds.size !== document.overview.assumptions.length) throw new Error('Assumptions contain duplicate IDs.');
  for (const r of all) {
    for (const id of r.assumptionIds) if (!assumptionIds.has(id)) throw new Error(`${r.id} references unknown assumption ${id}.`);
    if (r.origin === 'assumption' && !r.assumptionIds.length) throw new Error(`${r.id} needs a recorded assumption.`);
  }
  for (const collection of [document.details.userStories, document.details.useCases, document.details.dataEntities, document.details.interfaces, document.details.risks, document.uml ?? []]) {
    for (const item of collection) for (const id of item.requirementIds) if (!ids.has(id)) throw new Error(`Unknown requirement reference ${id}.`);
  }
  const storyIds = document.details.userStories.map(s => s.id), caseIds = document.details.useCases.map(u => u.id);
  if (new Set(storyIds).size !== storyIds.length || new Set(caseIds).size !== caseIds.length) throw new Error('Stories and use cases must have unique IDs.');
  const covered = new Set([...document.details.userStories, ...document.details.useCases].flatMap(x => x.requirementIds));
  for (const r of document.functionalRequirements) if (!covered.has(r.id)) throw new Error(`${r.id} is missing a story or use-case trace.`);
  const serialized = JSON.stringify(document);
  if (/\b(?:TBD|TBC|to be determined|ask the user|clarification question)\b/i.test(serialized)) throw new Error('The document contains unresolved placeholders instead of automatic assumptions.');
}
