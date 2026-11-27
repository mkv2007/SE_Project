---
name: ecommerce-requirements-document
description: Automatically turn a basic e-commerce idea into requirements, a justified SDLC recommendation and an IEEE-style SRS using LM Studio.
---

# E-commerce project requirements generator

Accept one plain-language project idea. Never ask follow-up questions or require technical context, interviews, source uploads, questionnaires or approval workflows. Infer a reasonable complete commerce scope and explicitly record missing details as assumptions.

Generate objectives, scope, roles/responsibilities, modules, functional and non-functional requirements, measurable acceptance criteria, stories, use cases with exceptions, constraints, assumptions, data entities, interfaces, technical and operational needs, risks and release increments. Preserve requirement/assumption/scenario traceability.

Use five bounded structured-output LM Studio stages in `src/mastra/generation.ts`. Do not silently replace failed inference with templates or examples. Show actual progress, failures, cancellation and retry. Use the configured exact model ID; otherwise discover a single available chat model.

Compare Agile, Waterfall, Spiral, V-Model and Incremental using six explained factors and declared profiles in `src/domain/sdlc.ts`. Explain the selected model, alternatives and delivery phases. Scores are advisory fit indices.

Assemble an SRS with introduction, overall description, specific requirements, scenarios, system specification, SDLC, verification, traceability and appendices. Link inferred targets to assumptions. Export PDF, Markdown, HTML, JSON, CSV and ZIP.

Automatically compile use case, domain class, sequence, activity and component UML diagrams from the validated specification. Include rendered diagrams in SRS PDF/HTML, editable PlantUML in Markdown and SVG/PNG/source files in the ZIP. Show project-specific requirement links and inferred design assumptions. Keep rendering local and never require extra diagram inputs or a third-party rendering service.

The domain is exclusively e-commerce. Do not implement finance, banking, stock-market, investment, lending, financial-analysis or payment-processing features. Hosted checkout is only an external commerce integration boundary.

Run the local app at loopback port 4120. New saved documents live under `.runtime/ecommerce`; prior workspace databases are excluded from this workflow. Run `npm run check`, `npm run test:browser` and, with a model loaded, `npm run test:live`.
