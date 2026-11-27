# Verification - 27 November 2026

The redesigned generator was checked on this Windows workspace with Node 24 and the running LM Studio server.

- TypeScript checking, all 23 automated tests and the production build passed. The eight UML tests were rerun after the final diagram layout adjustment and passed.
- Dependency audit: no known production dependency vulnerabilities reported.
- Controlled browser checks: single-input generation, all specification views, requirement search, saved history, five rendered UML previews, diagram zoom and all seven export formats passed.
- Responsive checks: 375, 430, 768, 1024 and 1440 pixel viewports passed without page-level horizontal overflow.
- Real LM Studio output: `qwen3.5-9b` generated the Handmade Ceramics Storefront Platform from one basic idea, producing 16 functional and 12 non-functional requirements, defined roles/modules, stories, use cases, assumptions, technical/operational specifications and an Agile recommendation.
- The actual generated project was opened in the production build. PDF, Markdown, HTML, JSON, CSV, complete ZIP and UML bundle downloads all succeeded. The final PDF contains 34 pages, including five diagram image pages. Those diagram pages were rendered and visually inspected for legibility and clipping, in addition to the earlier text-page checks.
- UML includes use case, domain class, sequence, activity and component diagrams. All five editable sources passed the PlantUML parser. SVG and PNG render locally without requiring Java, PlantUML or an external rendering service at runtime.
- UML tests cover relationship multiplicities, natural keys, collection references, legacy actors, hostile labels, requirement traceability, document rebuilding and embedded PDF/HTML diagrams.

Live testing exposed and resolved thinking-control incompatibility, overly broad rejection of negative exclusions, role-name mismatches and missing story traceability. Model requests now carry tested non-thinking compatibility flags, dynamic schemas bind roles/IDs, and uncovered requirements receive targeted additional stories.

The live verification script reused matching real-model stages while later stages were corrected; all reused responses were revalidated against the current schema and domain rules. No authored fixtures were substituted for inference. Production generation always calls LM Studio. These checks demonstrate the tested workflow, not guaranteed correctness for every idea or certification of generated specifications.

Local evidence is retained under `.runtime/ecommerce-verification`, including the generated document, exports, browser screenshots and `production-check.json`.

## Internal tool UI and SE_PROJECT rename

The application and project directory were renamed to `SE_PROJECT`. The implementation uses `src/platform/public/index.html`, `style.css` and `app.js`; this checkout has no `app/templates` directory or `tests/test_ui.py`.

- TypeScript checking, all 23 automated tests and the production build passed after the UI and branding changes. No dependencies were added.
- All original UI element IDs were retained. API routes, generation, polling, cancellation, search and export behavior were preserved.
- Controlled browser tests passed at 375, 430, 768, 1024 and 1440 pixels. Checks covered generation, navigation, requirement search, five UML previews, zoom, SRS and all seven export formats.
- The production app was checked again after moving the directory. Additional checks passed for the five navigation items, native source disclosure, inline form validation, expanded requirement evidence, mobile rows, failed generation and retry with the brief preserved. Failure responses were intercepted in the test browser; they did not create or modify project records.
- Desktop and mobile screenshots of the brief, requirements, delivery plan and UML views were visually inspected. The production server remained connected to LM Studio.
- Confidence is displayed as “Not assessed” because the document schema contains no confidence scores. The source library describes the actual brief and assumption evidence; no upload or external retrieval feature was added.

## Simplified navigation and saved analyses

The latest interface has two navigation options: Project idea and Saved projects. The source library, example selector and unassessed confidence column have been removed from the visible interface. Completed documents are saved by the existing backend before a job is marked complete; saved projects are shown only in their dedicated view. Opening one exposes all seven result tabs, its original idea, requirements, SDLC justification, scenarios, system details, SRS and UML.

- TypeScript checks, all 23 automated tests and the production build passed.
- Updated browser checks passed for an empty saved-project view, automatic saving, saved results reopening, persistence after reload, starting a new project without deleting earlier analyses, and all seven visible result tabs.
- Overview, scenario and system field coverage was checked against the rendered content. Requirement search, UML previews, SRS and all seven exports passed.
- Idea, results and saved-project layouts passed responsive checks down to 375 pixels. Desktop and mobile screenshots were inspected.
- The production app reopened an existing real LM Studio-generated project successfully. Saved-project navigation, validation, failure/retry handling and all exports passed against the production server.

## Model API alias

Qwen3.5-9B Q4_K_M was loaded through LM Studio under the API identifier `SE_PROJECT-Analyst`, using a 16,384-token context and one concurrent prediction. The workspace model setting was updated to that identifier, and the web app was restarted after checking that no analysis jobs were active. The underlying model files and saved analyses were preserved.

The updated `start_studio.cmd` successfully reused the loaded alias, started the local server and passed the doctor check. A real streamed JSON-schema request through `LmStudioClient` resolved the alias and returned a valid e-commerce object. This was a connection/structured-output smoke check, not a fresh full-document quality evaluation. The app health endpoint reported the alias as connected, the main page returned HTTP 200, TypeScript checking passed and all 23 automated tests passed. The README records the original Qwen model attribution and reload instructions.
