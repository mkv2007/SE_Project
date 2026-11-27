# E-commerce generator architecture

The project is a local TypeScript web application. Its only required project input is a short idea. The browser submits `{idea}` to `POST /api/generate`, polls the returned job and renders the final validated specification. No interviews, technical forms, follow-up questions or approval modules participate.

## Generation

`src/mastra/generation.ts` orchestrates five LM Studio stages: overview/assumptions, functional requirements, non-functional requirements, scenarios and system details. Each stage uses a bounded Zod/JSON schema and the same e-commerce-only autonomous analyst instructions. Later schemas constrain roles, requirement IDs and assumption IDs to the exact generated choices. Structural or reference errors trigger one automatic regeneration of the affected stage. Missing story coverage triggers a small targeted generation for the uncovered requirements. A failed inference is never replaced with a fixture.

`src/mastra/lm-studio.ts` discovers/verifies the exact chat model ID, sends OpenAI-compatible streamed chat-completion requests with JSON-schema constraints and consumes SSE across arbitrary network chunk boundaries. HTTP, connection, timeout, truncation, incomplete stream and validation failures remain explicit. Cancellation propagates through AbortSignal to the HTTP request.

`src/domain/sdlc.ts` ranks five declared profiles across six model-assessed project factors. `src/domain/srs.ts` assembles the complete numbered SRS and traceability CSV from validated structured data. HTML output escapes all text. PDF output embeds licensed Noto Sans fonts, measures text widths, wraps long tokens and paginates with headers/footers.

`src/domain/uml.ts` compiles five UML views from that same specification: use cases/actors, domain classes and identifiable references, the primary use-case sequence/activity flows, and proposed module/interface/data dependencies. It emits escaped SVG and sanitized PlantUML source. `uml-render.ts` rasterizes SVG locally with Resvg for PNG and PDF output, using bundled fonts and bounded image dimensions. No Java runtime or external rendering service is needed by the application. Diagram source and images share the same specification-derived model; design assumptions and requirement links are retained. Stored diagrams are regenerated on read so old projects and updated specifications have current views.

The SRS includes a numbered UML section with editable source in Markdown and rendered figures in HTML/PDF. The PDF uses appropriately sized diagram pages to preserve legibility. Complete exports include an `uml/` directory of SVG, PNG, PlantUML and a manifest. A dedicated UML ZIP and per-diagram routes support independent downloads. The browser input API remains strictly `{idea}`; diagram controls only change viewing size.

## Application

`src/platform/server.ts` serves the UI, serial generation queue, health endpoint, project history and exports. It always binds to loopback. Host, Origin and browser cross-site checks restrict requests. There are no user accounts or external publishing integrations.

`src/platform/store.ts` uses atomic local JSON writes in a new e-commerce data directory. Previous workspace databases are not read. Incomplete jobs become explicit failures on restart. This local single-user application stores documents in plaintext.

## Validation

Automated tests cover all five lifecycle choices, schema/reference validation, traceability, SRS coverage, HTML escaping, CSV injection prevention, multipage PDF output, the streamed LM Studio protocol, automatic repair, truncation, API generation and exports, cross-origin rejection and restart recovery. Browser verification covers the single-input flow, all seven document views, search, automatic saving, the separate Saved projects view, reopening after reload, seven export formats and mobile/desktop overflow. Live verification uses the configured actual LM Studio model and is separate from controlled tests.
