# SE_PROJECT - E-commerce Project Requirements Generator

Enter one basic project idea. SE_PROJECT automatically analyzes it with LM Studio, makes explicit assumptions, generates complete requirements, selects and explains an appropriate SDLC model, and assembles an IEEE-style Software Requirements Specification with UML diagrams. No technical questionnaire, follow-up questions, account setup or approval steps are required.

The application focuses exclusively on e-commerce. Previous domain modules, interview tools, reviewer workflows, research dashboards and source-upload screens have been removed. The existing `.env` and older saved databases are preserved; the new application only reads its new e-commerce data directory.

## Start on Windows

1. Open LM Studio, load a chat model supporting JSON-schema output, and start its local server (normally port 1234).
2. Double-click `start_workspace.cmd`.
3. Open **http://localhost:4120** and describe the store, marketplace or commerce module you want to build.

The launcher uses Node 24. For development with Node 22.22+ installed:

```powershell
npm install
npm run dev
```

An existing `.env` is honored. For a fresh setup, copy `.env.example` to `.env`. Set `LM_STUDIO_MODEL` to the exact model identifier returned by LM Studio, or leave it blank to discover one available chat model. An embeddings model does not count as a chat model.

This workspace uses **SE_PROJECT-Analyst** as the API alias for **Qwen3.5-9B Q4_K_M**. The alias names the project assistant; it does not represent a separately trained model. The underlying model and weights remain Qwen. The workspace's `.env` selects `LM_STUDIO_MODEL=SE_PROJECT-Analyst`.

After restarting LM Studio, double-click `start_studio.cmd` before starting the web app. It starts the local model server, reuses an already loaded alias or loads the downloaded `qwen3.5-9b` model under that alias, then checks the connection. If Qwen is already loaded under its default identifier, eject that instance first to avoid loading two copies. The alias load uses a 16,384-token context and one concurrent prediction. No model download is performed. LM Studio's model information panel will continue to show the actual Qwen model name.

The equivalent manual load command is `lms load qwen3.5-9b --identifier SE_PROJECT-Analyst --context-length 16384 --parallel 1`. Use the same identifier in `.env` when loading it manually. Other chat models remain supported by setting their actual API identifier instead; `start_studio.cmd` specifically prepares this workspace's Qwen alias.

```dotenv
LM_STUDIO_BASE_URL=http://127.0.0.1:1234/v1
LM_STUDIO_API_KEY=lm-studio
LM_STUDIO_MODEL=SE_PROJECT-Analyst
LM_STUDIO_TIMEOUT_MS=1200000
LM_STUDIO_MAX_TOKENS=7000
SE_PROJECT_PORT=4120
```

An 8k context window supports short ideas; 16k-32k gives more room for detailed descriptions. The application uses five bounded JSON-schema generation stages, streams the responses, requests non-thinking generation with LM Studio compatibility flags, validates output and retries invalid or truncated stages once automatically. Each stage has a configurable 20-minute deadline. Progress reflects actual stages; local models may take several minutes. A failed call is shown explicitly, with the idea preserved for retry. There is no template fallback presented as AI output.

## What is generated

- Overview, objectives, scope, user roles, responsibilities and core modules.
- Functional and measurable non-functional requirements, priorities, rationale, acceptance criteria and verification.
- Explicit assumptions, constraints, external dependencies, stories and use cases including exceptions.
- Data entities, interface specifications, technical and operational needs, risks, release increments and glossary.
- A justified comparison of Agile, Waterfall, Spiral, V-Model and Incremental, plus development phases and deliverables.
- A numbered IEEE-style SRS containing introduction, overall description, specific requirements, scenarios, system specification, SDLC, verification, traceability and appendices.
- Five project-specific UML diagrams: use case, domain class, sequence, activity and component views, with requirement links and explicit design assumptions.

Download the SRS as **PDF**, **Markdown**, **HTML** or **JSON**, requirements traceability as **CSV**, or everything as a **ZIP**. The SRS PDF and HTML include rendered UML diagrams; Markdown includes editable PlantUML definitions. Each diagram can also be downloaded as SVG, PNG or PlantUML source. A separate UML ZIP contains all five views. The PDF embeds Noto Sans fonts under the included open font license. Generated choices are proposed assumptions; the app does not claim certification or completed implementation tests.

The UML tab provides previews, actual-size viewing and downloads. Diagrams are compiled from the same roles, data entities, modules and use cases as the requirements. Rendering happens locally and needs no Java, external diagram service or additional model call. Existing saved projects receive diagrams automatically when opened. Sequence and activity views depict the primary shopping or module use case; the use-case view covers the full use-case catalogue. Class associations use identifiable field references and explicitly label inferred multiplicities as design assumptions.

## Local data and operation

Projects and generation jobs are saved atomically as local JSON under `.runtime/ecommerce`, or `SE_PROJECT_ECOMMERCE_DATA_DIR` if configured. Completed analyses appear in the dedicated **Saved projects** view, where they can be reopened with their requirements, SDLC justification, system specifications, SRS and UML diagrams. The idea screen only shows the project form. After generation, all seven analysis tabs are available and the result is marked as saved automatically. Reloading resumes job status checks. Cancel stops active inference; interrupted jobs are marked retryable failures on restart. Jobs run sequentially to avoid overwhelming the local model, with up to five queued jobs.

The retired Studio database is backed up under `.runtime/legacy-studio-data`; older reference documents are preserved under `.runtime/legacy-reference-documents`.

This is a local, single-user application bound to `127.0.0.1`. Documents and exports are plaintext. Model credentials stay on the server. Host, Origin and browser cross-site checks restrict access; generated content is escaped and served under a restrictive content security policy. Remote model endpoints require HTTPS.

## Commands and verification

```powershell
npm run doctor
npm run analyse -- "An online store for handmade ceramics"
npm run analyse -- --file examples/shopsphere.md
npm run check
npm run test:browser
npm run test:live
npm start
```

`doctor` checks connectivity and model selection. `test:live` uses real model output and writes a verified project and exports under `.runtime/ecommerce-verification`; it needs a running LM Studio server and can reuse matching, validated real-model stages. Production generation always calls LM Studio. `test:browser` uses local Microsoft Edge headlessly to check the single-input flow, generated views, search, exports and responsive layout with controlled test data. `check` runs type checking, automated tests and the production build. CLI exports go under `artifacts/ecommerce/<document-id>`.

Implementation details: [architecture](docs/PROJECT_SPECIFICATION.md), [SDLC policy](docs/ingested/ecommerce/sdlc-policy.md), [source boundaries](docs/ECOMMERCE_SOURCES.md).

See [verification results](docs/VERIFICATION.md) for the live-model and browser checks.
