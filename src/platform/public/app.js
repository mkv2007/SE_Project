const root = document.querySelector('#root');
const state = { projects: [], document: null, view: 'brief', tab: 'overview', busy: false, job: null, timer: null, search: '', health: null };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const list = values => `<ul>${values.map(value => `<li>${esc(value)}</li>`).join('')}</ul>`;
const tags = values => values.map(value => `<span class="tag">${esc(value)}</span>`).join('');
const examples = ['An online store for handmade ceramics', 'A marketplace for local farmers to sell fresh produce', 'A clothing store with size guides and easy returns'];
const tabs = [['overview','Overview'],['requirements','Requirements'],['journeys','Stories & use cases'],['system','System specifications'],['sdlc','SDLC & explanation'],['uml','UML diagrams'],['srs','Full SRS']];
const formatDate = value => new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'}).format(new Date(value));
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const result = await response.json(); if (!response.ok) throw Error(result.error || 'The request failed.'); return result;
}
function notice(text) { const node = document.querySelector('#notice'); node.textContent = text; node.classList.add('visible'); clearTimeout(state.timer); state.timer = setTimeout(() => node.classList.remove('visible'), 7000); }
function shell() {
  root.innerHTML = `<div class="app-shell">
    <aside class="sidebar" aria-label="Project navigation">
      <a class="brand" href="/" aria-label="SE_PROJECT home">SE_PROJECT</a>
      <nav class="main-nav" aria-label="Sections">
        <button id="show-brief" type="button" aria-current="page">Project idea</button>
        <button id="show-saved" type="button" aria-current="false">Saved projects</button>
      </nav>
    </aside>
    <div class="workspace">
      <header class="topbar"><span class="page-title">E-commerce projects</span><button class="new-project" id="new-project" type="button">New project</button></header>
      <main id="main">
        <div id="brief-panel">
        <section class="intro"><h1>Project idea</h1><p>Describe your e-commerce project. The completed analysis is saved automatically.</p></section>
        <section class="idea-card" aria-labelledby="idea-heading">
          <div class="card-heading"><h2 id="idea-heading">What would you like to build?</h2></div>
          <form id="idea-form">
            <label class="sr-only" for="idea">Your e-commerce project idea</label>
            <textarea id="idea" name="idea" minlength="3" maxlength="6000" rows="4" aria-describedby="brief-hint brief-validation" placeholder="An online bookstore selling used books, with condition filters and store pickup." required></textarea>
            <p id="brief-validation" class="validation-message">Enter a project idea with at least 3 characters.</p>
            <div class="input-meta"><span id="brief-hint">Missing details will be recorded as assumptions.</span><span id="char-count">0 / 6,000</span></div>
            <div hidden>${examples.map((x,i) => `<button type="button" data-example="${i}">${esc(x)}</button>`).join('')}</div>
            <div class="form-footer"><span class="muted">Ctrl + Enter to generate</span><button class="primary" id="generate" type="submit">Generate requirements</button></div>
          </form>
        </section>
        <section id="error-panel" hidden role="alert"></section>
        </div>
        <section id="progress-panel" hidden aria-live="polite"></section>
        <section id="saved-projects" hidden aria-labelledby="saved-heading">
          <div class="section-title"><h1 id="saved-heading">Saved projects</h1><span class="muted">Completed analyses: <span id="project-count">0</span></span></div>
          <p class="muted">Open a project to review its complete analysis, SRS and diagrams.</p>
          <nav id="history" aria-label="Saved projects"><p class="muted">Loading saved projects...</p></nav>
        </section>
        <section id="results" hidden aria-label="Generated project specification"></section>
        <section id="included" hidden></section>
      </main>
      <div hidden><button id="model-status" type="button"><span id="model-label"></span></button></div>
    </div>
  </div>`;
  document.querySelector('#idea-form').addEventListener('submit', event => { event.preventDefault(); void startGeneration(); });
  document.querySelector('#idea').addEventListener('input', updateCount);
  document.querySelector('#idea').addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); document.querySelector('#idea-form').requestSubmit(); } });
  document.querySelectorAll('[data-example]').forEach(button => button.addEventListener('click', () => { if (state.busy) return; document.querySelector('#idea').value = examples[Number(button.dataset.example)]; updateCount(); document.querySelector('#idea').focus(); }));
  document.querySelector('#new-project').addEventListener('click', () => { state.document = null; state.search = ''; document.querySelector('#error-panel').hidden = true; document.querySelector('#idea').value = ''; updateCount(); setView('brief'); renderHistory(); document.querySelector('#idea').focus(); });
  document.querySelector('#show-brief').addEventListener('click', () => { setView('brief'); document.querySelector('#idea').focus(); });
  document.querySelector('#show-saved').addEventListener('click', () => { setView('saved'); void refreshHistory().catch(error => notice(`Could not load saved projects. ${error.message} Reload to retry.`)); });
  document.querySelector('#model-status').addEventListener('click', checkHealth);
}
function setView(view) {
  state.view = view;
  document.querySelector('#brief-panel').hidden = view !== 'brief';
  document.querySelector('#saved-projects').hidden = view !== 'saved';
  document.querySelector('#results').hidden = view !== 'results' || !state.document;
  document.querySelector('#show-brief').setAttribute('aria-current', view === 'brief' ? 'page' : 'false');
  document.querySelector('#show-saved').setAttribute('aria-current', view !== 'brief' ? 'page' : 'false');
  document.querySelector('.page-title').textContent = view === 'results' ? 'Analysis results' : view === 'saved' ? 'Saved projects' : 'E-commerce projects';
  window.scrollTo({top:0,behavior:'smooth'});
}
function updateCount() { document.querySelector('#char-count').textContent = `${document.querySelector('#idea').value.length.toLocaleString()} / 6,000`; }
function setBusy(busy) { state.busy = busy; document.querySelector('#generate').disabled = busy; document.querySelector('#new-project').disabled = busy; document.querySelector('#generate').innerHTML = busy ? '<span class="spinner"></span> Generating requirements' : 'Generate requirements'; document.querySelector('#idea').disabled = busy; document.querySelectorAll('[data-example]').forEach(x => x.disabled = busy); }
async function checkHealth() {
  const button = document.querySelector('#model-status'); button.disabled = true;
  try { const health = await api('/api/health'); state.health = health; button.classList.toggle('offline', !health.connected); document.querySelector('#model-label').textContent = health.connected ? `LM Studio · ${health.model}` : 'LM Studio · Offline'; button.title = health.connected ? `Connected to ${health.model}. Click to recheck.` : health.error; }
  catch { button.classList.add('offline'); document.querySelector('#model-label').textContent = 'Connection unavailable'; }
  finally { button.disabled = false; }
}
async function refreshHistory() { state.projects = await api('/api/projects'); renderHistory(); }
function renderHistory() {
  document.querySelector('#project-count').textContent = state.projects.length;
  document.querySelector('#history').innerHTML = state.projects.length ? state.projects.map(p => `<button class="history-item ${state.document?.id === p.id ? 'active' : ''}" data-project="${esc(p.id)}"><strong>${esc(p.title)}</strong><span class="saved-idea">${esc(p.idea)}</span><span class="saved-meta"><span>${esc(p.requirements)} requirements · ${esc(p.model)}</span><time datetime="${esc(p.createdAt)}">${esc(formatDate(p.createdAt))}</time></span></button>`).join('') : '<div class="empty-history"><p>No saved projects yet. Completed analyses will appear here.</p></div>';
  document.querySelectorAll('[data-project]').forEach(button => button.addEventListener('click', () => { void openProject(button.dataset.project); }));
}
async function openProject(id) {
  try { state.document = await api(`/api/projects/${id}`); state.tab = 'overview'; state.search = ''; if (!state.busy) { document.querySelector('#idea').value = state.document.idea; updateCount(); } renderResults(); renderHistory(); setView('results'); }
  catch (error) { notice(error.message); }
}
async function startGeneration() {
  if (state.busy) return;
  const idea = document.querySelector('#idea').value.trim(); if (idea.length < 3) { notice('Describe your e-commerce idea in at least 3 characters.'); return; }
  document.querySelector('#error-panel').hidden = true; setBusy(true);
  try { const job = await api('/api/generate', {method:'POST',body:JSON.stringify({idea})}); localStorage.setItem('SE_PROJECT-ecommerce-job', job.id); renderProgress(job); document.querySelector('#progress-panel').scrollIntoView({behavior:'smooth',block:'center'}); await pollJob(job.id); }
  catch (error) { showError(error.message); setBusy(false); }
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function pollJob(id) {
  let failures = 0;
  while (true) {
    let job;
    try { job = await api(`/api/jobs/${id}`); failures = 0; }
    catch (error) { if (++failures >= 5) { showError('The app connection was interrupted. Reload to resume checking this generation.'); setBusy(false); return; } await pause(2000); continue; }
    state.job = job; renderProgress(job);
    if (job.status === 'completed') { localStorage.removeItem('SE_PROJECT-ecommerce-job'); setBusy(false); document.querySelector('#progress-panel').hidden = true; await refreshHistory().catch(error => notice(`Analysis saved. Could not refresh saved projects: ${error.message}`)); await openProject(job.resultId); void checkHealth(); return; }
    if (job.status === 'failed' || job.status === 'cancelled') { localStorage.removeItem('SE_PROJECT-ecommerce-job'); setBusy(false); document.querySelector('#progress-panel').hidden = true; if (job.status === 'failed') showError(job.error || 'Generation failed. Retry when LM Studio is ready.'); else notice('Generation cancelled. Your idea is still here.'); return; }
    await pause(1800);
  }
}
function renderProgress(job) {
  const panel = document.querySelector('#progress-panel'); panel.hidden = false;
  const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(job.createdAt))/1000));
  panel.innerHTML = `<div class="progress-top"><span class="spinner"></span><div><h3>${esc(job.progress.label)}</h3><p>${esc(job.progress.detail)}</p></div><button class="text-button" id="cancel-generation">Cancel</button></div><progress aria-label="Generation stages complete" max="${job.progress.total}" value="${job.progress.stage}"></progress><div class="progress-meta"><span>Stage ${job.progress.stage} of ${job.progress.total} · ${Math.floor(elapsed/60)}m ${elapsed%60}s elapsed</span><span>Generation can take several minutes.</span></div>`;
  document.querySelector('#cancel-generation').addEventListener('click', async event => { event.target.disabled = true; try { await api(`/api/jobs/${job.id}/cancel`,{method:'POST',body:'{}'}); } catch(error) {notice(error.message);} });
}
function showError(message) { setView('brief'); const panel = document.querySelector('#error-panel'); panel.hidden = false; panel.innerHTML = `<strong>Generation failed</strong><p>${esc(message)}</p><p>The brief is preserved. Check the reported issue, then retry.</p><button class="primary" type="submit" form="idea-form">Retry generation</button>`; }
function renderResults() {
  const d = state.document; if (!d) return;
  const results = document.querySelector('#results'); results.hidden = false; document.querySelector('#included').hidden = true;
  results.innerHTML = `<div class="result-title"><div><h2>${esc(d.overview.title)}</h2><p class="saved-status">Saved automatically · ${esc(formatDate(d.createdAt))}</p></div><div class="exports"><a class="primary small" href="/api/projects/${d.id}/export/pdf">Download SRS</a><details><summary>Export</summary><div class="export-menu">${[['md','SRS Markdown'],['html','SRS HTML'],['json','Structured JSON'],['csv','Traceability CSV'],['uml','UML diagrams'],['zip','Complete project ZIP']].map(([ext,label]) => `<a href="/api/projects/${d.id}/export/${ext}">${label}</a>`).join('')}</div></details></div></div>
    <div class="stats"><div><strong>${d.functionalRequirements.length}</strong><span>Functional requirements</span></div><div><strong>${d.nonfunctionalRequirements.length}</strong><span>Quality requirements</span></div><div><strong>${d.overview.roles.length}</strong><span>User roles</span></div><div><strong>${esc(d.lifecycle.selectedModel)}</strong><span>SDLC model</span></div></div>
    <nav class="tabs" aria-label="Specification sections">${tabs.map(([id,label]) => `<button data-tab="${id}" aria-current="${id === state.tab ? 'page' : 'false'}" class="${id === state.tab ? 'selected' : ''}">${label}</button>`).join('')}</nav><div id="result-content"></div>`;
  document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {state.tab=button.dataset.tab; renderResults(); document.querySelector(`[data-tab="${state.tab}"]`).focus();}));
  const content = document.querySelector('#result-content');
  if (state.tab === 'overview') content.innerHTML = overview(d);
  if (state.tab === 'requirements') { content.innerHTML = `<div class="section-title"><h3>Requirements</h3><label class="search-label">Search requirements<input type="search" id="requirement-search" placeholder="Search by feature, ID or module" value="${esc(state.search)}"></label></div><p class="muted">Expand a row to review evidence, acceptance criteria and verification.</p><div id="requirement-list"></div>`; renderRequirements(); document.querySelector('#requirement-search').addEventListener('input', event => {state.search=event.target.value; renderRequirements();}); }
  if (state.tab === 'journeys') content.innerHTML = journeys(d);
  if (state.tab === 'system') content.innerHTML = system(d);
  if (state.tab === 'sdlc') content.innerHTML = lifecycle(d);
  if (state.tab === 'uml') {content.innerHTML=uml(d);document.querySelectorAll('[data-diagram-zoom]').forEach(button=>button.addEventListener('click',()=>{const canvas=document.querySelector(`#diagram-${button.dataset.diagramZoom}`);const enlarged=canvas.classList.toggle('diagram-enlarged');button.setAttribute('aria-pressed',String(enlarged));button.textContent=enlarged?'Fit diagram':'Actual size';}));}
  if (state.tab === 'srs') { content.innerHTML = '<p class="muted">Loading the complete SRS…</p>'; void loadSrs(d, content); }
}
function overview(d) {const o=d.overview; return `<article class="document-card"><h3>Original idea</h3><p>${esc(d.idea)}</p><h3>Project overview</h3><p>${esc(o.overview)}</p><div class="callout"><strong>Business model</strong><p>${esc(o.businessModel)}</p></div><h3>Objectives</h3>${list(o.objectives)}<h3>Product perspective</h3><p>${esc(o.productPerspective)}</p><div class="two-columns"><div><h3>In scope</h3>${list(o.scope)}</div><div><h3>Out of scope</h3>${list(o.outOfScope)}</div></div></article><h3 class="section-heading">Core modules</h3><div class="module-grid">${o.modules.map(m=>`<article class="document-card"><h4>${esc(m.name)}</h4><p>${esc(m.purpose)}</p>${list(m.features)}</article>`).join('')}</div><h3 class="section-heading">User roles & responsibilities</h3><div class="module-grid">${o.roles.map(r=>`<article class="document-card"><h4>${esc(r.name)}</h4><p>${esc(r.description)}</p>${list(r.responsibilities)}<strong class="small-label">Permissions</strong>${list(r.permissions)}</article>`).join('')}</div><article class="document-card assumptions"><h3>Assumptions</h3><p class="muted">Proposed choices for details not specified in the brief.</p>${o.assumptions.map(a=>`<div class="assumption"><span class="tag">${esc(a.id)}</span><div><p>${esc(a.statement)}</p><small>${esc(a.rationale)}</small></div></div>`).join('')}<h3>Constraints</h3>${list(o.constraints)}<h3>Dependencies</h3>${list(o.dependencies)}</article>`;}
function renderRequirements() {
  const all=[...state.document.functionalRequirements,...state.document.nonfunctionalRequirements]; const query=state.search.toLowerCase();
  const filtered=all.filter(r=>JSON.stringify(r).toLowerCase().includes(query));
  document.querySelector('#requirement-list').innerHTML = `<p class="muted">${filtered.length} of ${all.length} requirements</p><div class="requirement-columns" aria-hidden="true"><span>ID</span><span>Title</span><span>Priority</span><span>Source</span><span></span></div>` + (filtered.length ? filtered.map(r=>`<details class="requirement"><summary><span class="req-id">${esc(r.id)}</span><strong>${esc(r.title)}</strong><span class="priority ${r.priority.toLowerCase()}">${esc(r.priority)}</span><span class="source-label">${r.origin==='idea'?'Project brief':'Assumption'}</span><span class="expand-icon" aria-hidden="true">+</span></summary><div class="requirement-body"><p>${esc(r.statement)}</p><p class="muted">${esc(r.module)}</p><h4>Evidence</h4><p>${esc(r.rationale)}</p><div class="origin">${r.origin==='idea'?'Source: project brief':'Source: inferred assumption'} ${tags(r.assumptionIds)}</div><h4>Acceptance criteria</h4>${list(r.acceptanceCriteria)}<h4>Verification</h4><p>${esc(r.verification)}</p></div></details>`).join('') : '<div class="empty-panel">No requirements match this search.</div>');
}
function journeys(d) {return `<h3 class="section-heading">User stories</h3><div class="module-grid">${d.details.userStories.map(s=>`<article class="document-card"><span class="tag">${esc(s.id)}</span><h4>${esc(s.role)}</h4><p>As a ${esc(s.role)}, I want to ${esc(s.action)}, so that ${esc(s.benefit)}.</p>${list(s.acceptanceCriteria)}<div class="link-tags">${tags(s.requirementIds)}</div></article>`).join('')}</div><h3 class="section-heading">Use cases</h3>${d.details.useCases.map(u=>`<article class="document-card"><span class="tag">${esc(u.id)}</span><h3>${esc(u.title)}</h3><p><strong>Actor:</strong> ${esc(u.actor)} · <strong>Trigger:</strong> ${esc(u.trigger)}</p><h4>Preconditions</h4>${list(u.preconditions)}<h4>Main flow</h4><ol>${u.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol><h4>Exceptions</h4>${list(u.exceptions)}<h4>Postconditions</h4>${list(u.postconditions)}<div class="link-tags">${tags(u.requirementIds)}</div></article>`).join('')}`;}
function system(d) {const t=d.details; return `<div class="two-columns"><article class="document-card"><h3>Technical requirements</h3>${list(t.technicalRequirements)}</article><article class="document-card"><h3>Operational requirements</h3>${list(t.operationalRequirements)}</article></div><h3 class="section-heading">Data entities</h3><div class="module-grid">${t.dataEntities.map(e=>`<article class="document-card"><h4>${esc(e.name)}</h4><p>${esc(e.purpose)}</p>${list(e.fields)}<p><strong>Retention:</strong> ${esc(e.retention)}</p>${tags(e.requirementIds)}</article>`).join('')}</div><h3 class="section-heading">System interfaces</h3>${t.interfaces.map(i=>`<article class="document-card"><span class="tag">${esc(i.type)}</span><h4>${esc(i.name)}</h4><p>${esc(i.description)}</p><div class="two-columns"><div><strong>Inputs</strong>${list(i.inputs)}</div><div><strong>Outputs</strong>${list(i.outputs)}</div></div><p><strong>Failure handling:</strong> ${esc(i.failureHandling)}</p>${tags(i.requirementIds)}</article>`).join('')}<h3 class="section-heading">Risks & mitigations</h3>${t.risks.map(r=>`<article class="document-card"><span class="tag">${esc(r.id)} · ${esc(r.impact)} impact</span><p>${esc(r.description)}</p><p><strong>Mitigation:</strong> ${esc(r.mitigation)}</p>${tags(r.requirementIds)}</article>`).join('')}<h3 class="section-heading">Proposed releases</h3><div class="module-grid">${t.releasePlan.map(r=>`<article class="document-card"><h4>${esc(r.release)}</h4>${list(r.scope)}<strong>Exit criteria</strong>${list(r.exitCriteria)}</article>`).join('')}</div><article class="document-card"><h3>Plain-English glossary</h3><dl>${t.glossary.map(g=>`<dt>${esc(g.term)}</dt><dd>${esc(g.definition)}</dd>`).join('')}</dl></article>`;}
function lifecycle(d) {const l=d.lifecycle; return `<article class="recommendation"><p class="muted">Recommended SDLC model</p><h3>${esc(l.selectedModel)}</h3><p>${esc(l.justification[0])}</p></article><article class="document-card"><h3>Why this model fits</h3>${list(l.justification.slice(1))}<h3>SDLC comparison</h3><div class="rankings">${l.ranking.map((r,i)=>`<div class="ranking"><div><strong>${i+1}. ${esc(r.model)}</strong><span>${r.score}/100 fit</span></div><progress max="100" value="${r.score}" aria-label="${esc(r.model)} suitability"></progress><p>${esc(r.explanation)}</p></div>`).join('')}</div><p class="muted">${esc(l.methodology)}</p></article><h3 class="section-heading">Development phases</h3>${l.phases.map((p,i)=>`<article class="document-card phase"><span class="step-number">${String(i+1).padStart(2,'0')}</span><div><h3>${esc(p.name)}</h3>${list(p.activities)}<p><strong>Owners:</strong> ${esc(p.roles.join(', '))}</p><h4>Deliverables</h4>${list(p.deliverables)}<h4>Exit criteria</h4>${list(p.exitCriteria)}</div></article>`).join('')}`;}
async function loadSrs(d, node) {
  try { const result = await api(`/api/projects/${d.id}/srs`);
    if (state.document?.id !== d.id || state.tab !== 'srs') return;
    node.innerHTML=`<article class="document-card srs-document">${result.html}</article>`;
  } catch(error) {node.innerHTML=`<p>${esc(error.message)}</p>`;}
}
function uml(d){return `<div class="section-title"><div><h3>UML diagrams</h3><p class="muted">Diagrams derived from the requirements, roles and use cases.</p></div><a class="secondary small" href="/api/projects/${d.id}/export/uml">Download UML</a></div>${(d.uml||[]).map(diagram=>`<article class="document-card uml-card"><div class="uml-card-heading"><div><span class="tag">${esc(diagram.kind)}</span><h3>${esc(diagram.title)}</h3></div><div class="diagram-actions"><button class="text-button" data-diagram-zoom="${esc(diagram.id)}" aria-pressed="false">Actual size</button><a href="/api/projects/${d.id}/uml/${diagram.id}.svg" target="_blank" rel="noopener">Open diagram</a></div></div><p>${esc(diagram.description)}</p><div class="diagram-canvas" id="diagram-${esc(diagram.id)}" tabindex="0" role="region" aria-label="${esc(diagram.title)} preview"><img class="uml-preview" src="/api/projects/${d.id}/uml/${diagram.id}.svg" alt="${esc(diagram.title)} for ${esc(d.overview.title)}" loading="lazy"></div><div class="diagram-downloads">${[['svg','SVG image'],['png','PNG image'],['puml','Editable PlantUML']].map(([format,label])=>`<a href="/api/projects/${d.id}/uml/${diagram.id}.${format}?download=1">${label}</a>`).join('')}</div><div class="link-tags">${tags(diagram.requirementIds)}</div>${diagram.assumptions.length?`<details class="diagram-notes"><summary>Design assumptions</summary>${list(diagram.assumptions)}</details>`:''}<details class="diagram-notes"><summary>View editable source</summary><pre>${esc(diagram.source)}</pre></details></article>`).join('')}`;}
shell();
void checkHealth();
void refreshHistory().catch(error=>notice(error.message));
const savedJob = localStorage.getItem('SE_PROJECT-ecommerce-job');
if (savedJob && /^[a-f0-9-]{36}$/i.test(savedJob)) { setBusy(true); void api(`/api/jobs/${savedJob}`).then(job=>{document.querySelector('#idea').value=job.idea;updateCount();return pollJob(savedJob);}).catch(error=>{setBusy(false);localStorage.removeItem('SE_PROJECT-ecommerce-job');notice(error.message);}); }
