# ExportReady ADK Agents (`agents/`)

Built with `@google/adk` (TypeScript) wrapping the deterministic ExportReady pipeline.

## Architecture

- **`extraction_agent`** (`LlmAgent`): uses configurable Gemini model, instructed that document text is untrusted data, allowlisted ONLY to `extract_document`.
- **`second_reader_step`** (`BaseAgent`): deterministic Path B reader (`src/lib/extract/pathB.ts`).
- **`parallel_read_step`** (`ParallelAgent`): runs Path A and Path B readers concurrently.
- **`merge_step`** (`BaseAgent`): deterministic `mergeClaims` and `canonicalValue` (`src/lib/extract/merge.ts`).
- **`rules_step`** (`BaseAgent`): deterministic `runAllRules`, `groupIssues`, and `suggestFix` (`src/lib/rules/`).
- **`recheck_checks_loop`** (`LoopAgent`, `maxIterations: 3`): re-runs merge and rules after a correction and stops when no new failures appear (`escalate: true`) or after 3 iterations.
- **`explainer_agent`** (`LlmAgent`): allowlisted ONLY to `draft_clarification_email` and `create_review_task`.
- **`exportready_pipeline`** (`SequentialAgent`, exported as `rootAgent`): `intake_step -> parallel_read_step -> recheck_checks_loop -> explainer_step`.

## Model Configuration (Gemini API vs Vertex AI)

Set in `config/model.json` or environment variables:
- **Gemini API (default)**: set `GEMINI_API_KEY` (or `GOOGLE_GENAI_API_KEY`).
- **Vertex AI**: set `GOOGLE_GENAI_USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, and `GOOGLE_CLOUD_LOCATION`.

## Running the ADK Dev UI

```bash
npx adk web agents
```

## Evaluation Cases

3 evaluation cases are defined in `agents/eval/exportready.evalset.json`:
1. `clean_pack`
2. `one_planted_mismatch`
3. `disputed_weight`

Run the ADK pipeline verification tests:

```bash
npx vitest run tests/adk-pipeline.test.ts
```
