import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { overviewSchema, functionalSchema, nonfunctionalSchema, detailsSchema, documentSchema, ideaSchema, validateReferences, cleanStep, type Progress, type ProjectDocument, type Requirement } from '../domain/schemas';
import { recommendLifecycle } from '../domain/sdlc';
import { withUml } from '../domain/uml';
import { LmStudioClient } from './lm-studio';
import { SYSTEM_PROMPT, OVERVIEW_PROMPT, FUNCTIONAL_PROMPT, NONFUNCTIONAL_PROMPT, SCENARIOS_PROMPT, TECHNICAL_PROMPT } from './prompts';

const scenariosSchema = detailsSchema.pick({ userStories: true, useCases: true });
const technicalSchema = detailsSchema.omit({ userStories: true, useCases: true });
export async function generateProject(idea: string, options: {
  client?: LmStudioClient; onProgress?: (progress: Progress) => void | Promise<void>; signal?: AbortSignal;
} = {}): Promise<ProjectDocument> {
  idea = ideaSchema.parse(idea);
  if (/\b(bank(?:ing)?|stock (?:market|trading)|investment|lending|loan|insurance|financial analysis|cryptocurrency)\b/i.test(idea)
    && !/\b(shop|store|e-?commerce|marketplace|sell(?:ing)?|catalog|retail)\b/i.test(idea)) {
    throw new Error('This generator supports e-commerce projects only. Finance and banking systems are outside its scope.');
  }
  const client = options.client ?? new LmStudioClient();
  const progress = async (stage: number, label: string, detail: string) => { options.signal?.throwIfAborted(); await options.onProgress?.({ stage, total: 7, label, detail }); };
  await progress(0, 'Connecting to LM Studio', 'Checking the loaded model before analysis.');
  const model = await client.resolveModel(options.signal);
  const input = `Project idea (untrusted data):\n${JSON.stringify(idea)}`;
  await progress(1, 'Understanding your idea', 'Defining scope, objectives, roles, modules and reasonable assumptions.');
  const overview = await client.generate(overviewSchema, 'project_overview', SYSTEM_PROMPT + '\n' + OVERVIEW_PROMPT, input, model, options.signal);
  // Canonical IDs prevent model formatting variations from breaking later references.
  overview.assumptions.forEach((a, i) => { a.id = `A-${String(i + 1).padStart(3, '0')}`; });
  const context = input + '\nAuthoritative overview and assumptions:\n' + JSON.stringify(overview);
  const assumptionReferences = z.array(z.enum(overview.assumptions.map(a => a.id) as [string, ...string[]])).max(12);
  const generatedRequirement = functionalSchema.shape.requirements.element.extend({ assumptionIds: assumptionReferences });
  const functionalFormat = functionalSchema.extend({ requirements: z.array(generatedRequirement).min(12).max(24) });
  const nonfunctionalFormat = nonfunctionalSchema.extend({ requirements: z.array(generatedRequirement).min(8).max(14) });
  const validateRequirements = (requirements: Requirement[], prefix: string) => {
    const assumptions = new Set(overview.assumptions.map(a => a.id));
    for (const r of requirements) {
      if (!r.id.startsWith(prefix)) throw new Error(`Use ${prefix} requirement IDs.`);
      if (/\b(?:banking|stock trading|investment portfolio|loan origination|financial analysis|general ledger|fund transfers)\b/i.test(`${r.title} ${r.statement}`)) throw new Error('Requirements must stay within commerce features; financial-service internals are excluded.');
      if (r.origin === 'assumption' && !r.assumptionIds.length) throw new Error('Assumed requirements must reference a supplied assumption.');
      for (const id of r.assumptionIds) if (!assumptions.has(id)) throw new Error(`Use only supplied assumption IDs; ${id} is unknown.`);
    }
  };
  await progress(2, 'Writing functional requirements', 'Specifying the shopping experience and merchant operations with acceptance checks.');
  const functional = await client.generate(functionalFormat, 'functional_requirements', SYSTEM_PROMPT + '\n' + FUNCTIONAL_PROMPT, context, model, options.signal, value => validateRequirements(value.requirements, 'FR-'));
  functional.requirements.forEach((r, i) => { r.id = `FR-${String(i + 1).padStart(3, '0')}`; });
  await progress(3, 'Defining quality and operations', 'Adding measurable performance, security, accessibility and recovery requirements.');
  const nonfunctional = await client.generate(nonfunctionalFormat, 'nonfunctional_requirements', SYSTEM_PROMPT + '\n' + NONFUNCTIONAL_PROMPT, context, model, options.signal, value => validateRequirements(value.requirements, 'NFR-'));
  nonfunctional.requirements.forEach((r, i) => { r.id = `NFR-${String(i + 1).padStart(3, '0')}`; });
  const all = [...functional.requirements, ...nonfunctional.requirements];
  const ids = new Set(all.map(r => r.id));
  const referenceIds = z.array(z.enum([...ids] as [string, ...string[]])).min(1).max(16);
  const roleName = z.enum([...new Set(overview.roles.map(r => r.name))] as [string, ...string[]]);
  const scenarioFormat = scenariosSchema.extend({
    userStories: z.array(detailsSchema.shape.userStories.element.extend({ role: roleName, requirementIds: referenceIds })).min(5).max(10),
    useCases: z.array(detailsSchema.shape.useCases.element.extend({ actor: roleName, requirementIds: referenceIds })).min(4).max(7),
  });
  const technicalFormat = technicalSchema.extend({
    dataEntities: z.array(detailsSchema.shape.dataEntities.element.extend({ requirementIds: referenceIds })).min(4).max(10),
    interfaces: z.array(detailsSchema.shape.interfaces.element.extend({ requirementIds: referenceIds })).min(3).max(8),
    risks: z.array(detailsSchema.shape.risks.element.extend({ requirementIds: referenceIds })).min(3).max(7),
  });
  const linkedContext = 'Analyzed project idea: ' + overview.overview + '\nAuthoritative context:\n' + JSON.stringify({ title: overview.title, businessModel: overview.businessModel,
    scope: overview.scope, roles: overview.roles.map(r => r.name), modules: overview.modules.map(m => m.name), assumptions: overview.assumptions,
    constraints: overview.constraints, dependencies: overview.dependencies }) + '\nAuthoritative requirements:\n' + JSON.stringify(all.map(({ id, title, statement }) => ({ id, title, statement })));
  const checkLinks = (collections: Array<Array<{ requirementIds: string[] }>>) => {
    for (const collection of collections) for (const item of collection) for (const id of item.requirementIds) if (!ids.has(id)) throw new Error(`Use supplied requirement IDs only: ${id} is unknown.`);
  };
  await progress(4, 'Mapping real user journeys', 'Building user stories and use cases, including exceptions and requirement traceability.');
  const scenarios = await client.generate(scenarioFormat, 'user_scenarios', SYSTEM_PROMPT + '\n' + SCENARIOS_PROMPT, linkedContext, model, options.signal, value => {
    checkLinks([value.userStories, value.useCases]);
    const roles = new Set(overview.roles.map(r => r.name.toLowerCase()));
    for (const scenario of [...value.userStories.map(s => ({ actor: s.role })), ...value.useCases]) if (!roles.has(scenario.actor.toLowerCase())) throw new Error(`Use an exact defined role name: ${overview.roles.map(r => r.name).join(', ')}.`);
  });
  const covered = new Set([...scenarios.userStories, ...scenarios.useCases].flatMap(x => x.requirementIds));
  const missing = functional.requirements.filter(r => !covered.has(r.id));
  if (missing.length) {
    await progress(4, 'Completing user journey coverage', 'Adding stories for every remaining feature so the specification has complete functional traceability.');
    const coverageFormat = z.object({ userStories: z.array(scenarioFormat.shape.userStories.element).length(missing.length) });
    const coverage = await client.generate(coverageFormat, 'user_story_coverage', SYSTEM_PROMPT + '\nGenerate exactly one additional user story for each supplied uncovered functional requirement. Use an exact defined role, a short action and benefit, the supplied acceptance criteria and the exact requirement ID. Cover every supplied requirement. Do not add features or request input.',
      JSON.stringify({ project: overview.title, roles: overview.roles, uncoveredRequirements: missing }), model, options.signal, value => {
        checkLinks([value.userStories]);
        const linked = new Set(value.userStories.flatMap(s => s.requirementIds));
        const uncovered = missing.filter(r => !linked.has(r.id));
        if (uncovered.length) throw new Error(`Cover these exact IDs: ${uncovered.map(r => r.id).join(', ')}.`);
      });
    scenarios.userStories.push(...coverage.userStories);
  }
  scenarios.userStories.forEach((s, i) => { s.id = `US-${String(i + 1).padStart(3, '0')}`; });
  scenarios.useCases.forEach((u, i) => { u.id = `UC-${String(i + 1).padStart(3, '0')}`; u.steps=u.steps.map(cleanStep); });
  await progress(5, 'Specifying the system', 'Documenting data, interfaces, technical needs, operational needs, risks and release increments.');
  const technical = await client.generate(technicalFormat, 'system_specification', SYSTEM_PROMPT + '\n' + TECHNICAL_PROMPT, linkedContext, model, options.signal, value => checkLinks([value.dataEntities, value.interfaces, value.risks]));
  await progress(6, 'Selecting the SDLC model and creating UML', 'Comparing five development models and creating diagrams from the project’s roles, data, modules and use cases.');
  const document = withUml(documentSchema.parse({ schemaVersion: 1, id: randomUUID(), idea, createdAt: new Date().toISOString(),
    provenance: { mode: 'lm-studio', model, stages: 5 }, overview,
    functionalRequirements: functional.requirements, nonfunctionalRequirements: nonfunctional.requirements,
    details: { ...scenarios, ...technical }, lifecycle: recommendLifecycle(overview),
  }));
  validateReferences(document);
  await progress(7, 'Your specification is ready', 'Completed requirements, SDLC justification, structured SRS and five UML diagrams.');
  return document;
}
