import { factorNames, modelNames, type Overview, type Lifecycle } from './schemas';

// Declared, equal-weight profile distances; scores express fit, not probabilities.
const profiles = {
  Agile: [3, 4, 5, 3, 3, 5],
  Waterfall: [2, 1, 1, 3, 2, 1],
  Spiral: [5, 5, 3, 4, 5, 2],
  'V-Model': [4, 1, 1, 5, 4, 1],
  Incremental: [3, 2, 3, 3, 4, 4],
} as const;
const explanations = {
  Agile: 'Short iterations suit evolving storefront behavior and frequent usability feedback.',
  Waterfall: 'Sequential delivery suits a small, stable scope with well-understood dependencies.',
  Spiral: 'Risk-driven prototypes suit large, complex projects with uncertain integrations.',
  'V-Model': 'Paired specification and verification stages suit stable scope with demanding validation.',
  Incremental: 'Independent releases suit a modular commerce platform that must deliver value progressively.',
};
const labels = {complexity:'Project complexity',uncertainty:'Scope uncertainty',changeFrequency:'Expected requirement changes',verificationNeed:'Verification needs',scopeSize:'Project scope',deliveryUrgency:'Delivery urgency'};
export function recommendLifecycle(overview: Overview): Lifecycle {
  const ranking = modelNames.map(model => ({ model,
    score: Math.round((1 - factorNames.reduce((n, key, i) => n + Math.abs(overview.factors[key].rating - profiles[model][i]!), 0) / 24) * 100),
    explanation: (()=>{
      const differences=factorNames.map((key,i)=>({key,difference:profiles[model][i]!-overview.factors[key].rating})).filter(x=>x.difference!==0).sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference)).slice(0,2);
      return explanations[model]+(differences.length?' Compared with this project, its profile expects '+differences.map(x=>`${x.difference>0?'higher':'lower'} ${labels[x.key].toLowerCase()}`).join(' and ')+'.':' Its profile matches all six assessed project factors.');
    })(),
  })).sort((a, b) => b.score - a.score || modelNames.indexOf(a.model) - modelNames.indexOf(b.model));
  const selectedModel = ranking[0]!.model;
  const phases = [
    { name: 'Scope and requirements', activities: ['Validate the generated scope and explicit assumptions against the project objectives.', 'Prioritize the requirement backlog and map each feature to an acceptance check.'], roles: ['Product owner', 'Business analyst'], deliverables: ['SRS', 'Prioritized backlog', 'Assumption register'], exitCriteria: ['Every planned feature has a requirement ID, owner and acceptance criteria.'] },
    { name: 'Experience and architecture', activities: ['Design accessible customer journeys and administration screens.', 'Model catalog, inventory and order lifecycles; define integration contracts and access boundaries.'], roles: ['Designer', 'Architect'], deliverables: ['User journey designs', 'Data model', 'Interface contracts'], exitCriteria: ['Designs cover the core modules and failure paths in the SRS.'] },
    { name: 'Implementation', activities: ['Implement prioritized modules with automated checks and code review.', 'Integrate catalog, inventory, order fulfillment and notifications according to the planned release scope.'], roles: ['Developers', 'Technical lead'], deliverables: ['Versioned application', 'Automated checks', 'Deployment configuration'], exitCriteria: ['The release scope meets its functional acceptance criteria.'] },
    { name: 'Verification and acceptance', activities: ['Execute requirement-linked functional, accessibility, security, recovery and load checks.', 'Verify use-case exceptions and the specified non-functional targets in a representative environment.'], roles: ['QA engineer', 'Product owner', 'Security reviewer'], deliverables: ['Test results', 'Requirement traceability', 'Acceptance record'], exitCriteria: ['All Must requirements pass verification; critical defects are resolved.'] },
    { name: 'Release and operation', activities: ['Deploy with a rollback path, monitoring, backups and support instructions.', 'Observe customer journeys and prioritize improvements based on operational evidence.'], roles: ['Operations engineer', 'Support lead', 'Product owner'], deliverables: ['Release runbook', 'Monitoring dashboard', 'Recovery procedure'], exitCriteria: ['Smoke checks, alerts and restore checks pass; support ownership is assigned.'] },
  ];
  if (selectedModel === 'Agile') phases[2]!.activities.unshift('Repeat design, implementation and verification in proposed two-week iterations; demonstrate each increment.');
  if (selectedModel === 'Spiral') phases[1]!.activities.unshift('Prototype the highest-risk integration before committing to each cycle; reassess risk after every cycle.');
  if (selectedModel === 'V-Model') phases[0]!.activities.push('Design acceptance, system, integration and unit verification alongside their corresponding specification levels.');
  if (selectedModel === 'Incremental') phases[2]!.activities.unshift('Deliver the release-plan modules as usable increments, verifying integration after every increment.');
  if (selectedModel === 'Waterfall') phases[0]!.activities.push('Baseline the defined scope before architecture; record and assess subsequent scope changes.');
  return { selectedModel, ranking, phases,
    methodology: 'Equal-weight distance from five declared SDLC profiles across six model-assessed factors (1-5). Fit scores are advisory indices, not probabilities. Equal scores use the fixed order: Agile, Waterfall, Spiral, V-Model, Incremental.',
    justification: [`For ${overview.title}, ${selectedModel} provides the best overall profile match. ${explanations[selectedModel]}`, ...factorNames.map(key => `${labels[key]}: ${overview.factors[key].rating}/5. ${overview.factors[key].reason}`),
      ranking[0]!.score===ranking[1]!.score?`${selectedModel} and ${ranking[1]!.model} share a ${ranking[0]!.score}/100 fit score. The declared tie-break order selects ${selectedModel}; ${ranking[1]!.model} remains a suitable alternative.`:`${selectedModel} scores ${ranking[0]!.score}/100; ${ranking[1]!.model} is the next alternative at ${ranking[1]!.score}/100.`],
  };
}
