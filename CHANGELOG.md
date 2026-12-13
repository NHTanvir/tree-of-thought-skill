# Changelog

## Unreleased

## 0.1.0

- First release.
- `tot` CLI: isolated diverge calls through 8 frames, token-overlap de-duplication, a critic that scores in chunks of at most 6 with a final ranking, trap flags that require a reason, and three deepened picks.
- Providers: Anthropic Messages API and any OpenAI-compatible endpoint over plain `fetch`, with retries on 429 and 5xx. Requests never include tools.
- Separate critic model and endpoint with `--critic-model` and `--critic-base-url`.
- `scoring.json` with custom weights and regex trap rules.
- Budget caps with `--max-calls` and `--max-output-tokens`, `--dry-run` call plan, and partial reports with exit code 3.
- Each run writes `runs/<id>.json` with every request, response and usage count, plus a Markdown report.
- `skills/tree-of-thought/SKILL.md` runs the same protocol with the host agent's subagents when no key is set.
