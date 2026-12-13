# tree-of-thought-skill vs adhd

[UditAkhourii/adhd](https://github.com/UditAkhourii/adhd) popularised running isolated reasoning branches under different cognitive frames and then pruning them with a critic. This project builds on that idea, and credit for the frame approach goes there.

The facts about adhd below are taken from its repository and issue tracker as of 2026-12-13.

| | tree-of-thought-skill | adhd |
|---|---|---|
| Branch execution | Plain text completion over HTTP; no `tools` field is ever sent | Claude Agent SDK sessions |
| Permissions | Nothing to grant or bypass | Issue #63 reports the published npm package `adhd-agent@0.1.4` still runs generation with `bypassPermissions`; the fix is on `main` but unreleased |
| Vendors | Anthropic Messages API or any OpenAI-compatible endpoint (OpenAI, OpenRouter, Ollama, llama.cpp) | Claude only; cross-LLM support is requested in issue #53 |
| Critic at many branches | Token-overlap de-duplication, chunks of at most 6, then a final ranking among chunk winners | Issue #48 requests chunked or pairwise scoring because of critic context overload |
| Custom scoring | `scoring.json` with weights and regex trap rules | Issue #47 requests pluggable scorers |
| Budget | `--max-calls`, `--max-output-tokens`, `--dry-run` | Not compared here |
| No-key use | `SKILL.md` runs the protocol with the host agent's subagents | Not compared here |
| Frames | 8 built in | Frame packs |
| Ecosystem | New project | Established, with adopters |

## When to pick which

Use tree-of-thought-skill when you want divergent ideation with any model, including local ones, with no agent permissions and a fixed budget.

Use adhd when you want its paper-backed Claude Agent SDK engine, its frame packs and its adopter ecosystem.

## Quality comparison

No head-to-head quality benchmark has been run. Results: not yet run.
