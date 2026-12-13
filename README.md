# tree-of-thought-skill: tree-of-thought ideation for Claude Code, Codex and any LLM

Ask once, get ideas from isolated "frames", a scaling critic that names the traps, and three deepened picks — on any LLM, with no tool access.

```
npx skills add NHTanvir/tree-of-thought-skill        # skill mode, no key needed
npx tree-of-thought-skill "design a retry strategy" --model <generator> --critic-model <critic> --dry-run
# local: --base-url http://localhost:11434/v1 --model qwen3
```

## What it does

1. **Diverge.** The problem goes through 4 to 8 thinking frames (inversion, delete it, 10x scale, adversary, analogy, user in a hurry, cost first, time travel). Each frame is a separate request that sees only its frame and the problem.
2. **De-duplicate.** Near-identical ideas are merged by token overlap, with no model call.
3. **Critique.** A critic scores ideas in chunks of at most 6 on feasibility, novelty, fit and risk, and flags traps. A trap flag without a reason is rejected. Chunk winners then meet in a final ranking round.
4. **Deepen.** The top three get a plan, risks and a first step.
5. **Report.** A Markdown report (top picks, shortlist, traps, frame coverage) and a JSON file with every request, response and token count.

## Two ways to use it

### Skill mode (no key)

```bash
npx skills add NHTanvir/tree-of-thought-skill
```

Or copy `skills/tree-of-thought/` into your agent's skills folder (for Claude Code: `~/.claude/skills/` or `.claude/skills/` in a project). Then ask for options in plain words, for example "give me a few ways to add rate limiting to our API". The skill runs the same protocol with your agent's own subagents: one fresh subagent per frame, a separate critic, and the same report format.

### CLI mode

Requires Node 22.18 or newer. The package is not on npm yet; until it is, run from a clone:

```bash
git clone https://github.com/NHTanvir/tree-of-thought-skill
cd tree-of-thought-skill
npm ci && npm run build
node dist/cli.js "design a retry strategy for our payment webhook" --model <id> --dry-run
```

The examples below use `tot`, the installed command name (`node dist/cli.js` from a clone).

Hosted models:

```bash
export ANTHROPIC_API_KEY=...   # or OPENAI_API_KEY, or TOT_API_KEY for any endpoint
tot "name our new queue service" --model <claude-model> --critic-model <other-model> \
  --critic-base-url https://api.openai.com/v1
```

Local models (Ollama, llama.cpp, LM Studio, vLLM):

```bash
tot "design a retry strategy" --base-url http://localhost:11434/v1 --model qwen3
```

### Flags

| Flag | Default | Meaning |
|---|---|---|
| `--model` | required | Generator model |
| `--critic-model` | same as `--model` | Critic model; can be another vendor |
| `--provider`, `--critic-provider` | guessed | `anthropic` or `openai` (any OpenAI-compatible endpoint) |
| `--base-url`, `--critic-base-url` | vendor default | Endpoint base URL |
| `--frames` | 6 | Number of frames, 1 to 8 |
| `--seed` | 1 | Seed for frame selection; same seed, same frames |
| `--scoring` | built-in | Path to a `scoring.json` |
| `--max-calls` | 30 | Hard cap on requests |
| `--max-output-tokens` | 30000 | Hard cap on output tokens for the whole run |
| `--call-tokens` | 1200 | Largest `max_tokens` for one request |
| `--out` | `./runs` | Where `<id>.json` and `<id>.md` are written |
| `--json` | off | Print the run JSON instead of the report |
| `--dry-run` | off | Print the call plan and exit without sending anything |

Exit codes: `0` report written, `1` provider error after retries, `2` bad flags or config, `3` budget hit (partial report written).

### Custom scoring

```json
{
  "weights": { "feasibility": 1, "novelty": 0.5, "fit": 2, "risk": 1.5 },
  "traps": [{ "pattern": "rewrite (it|everything) from scratch", "reason": "Full rewrites rarely finish on time." }]
}
```

Total = feasibility × w + novelty × w + fit × w − risk × w. Trap patterns are case-insensitive regular expressions matched against each idea; every rule needs a reason. See `scoring.example.json`.

## Safety by design

- Every branch is a plain text completion over HTTP. No `tools`, `tool_choice` or `functions` field is ever sent, and a test enforces it. There are no agent sessions and no permissions to bypass.
- No vendor SDKs and no runtime dependencies: only Node's built-in `fetch`.
- Budgets are hard caps, and `--dry-run` shows the plan before you spend anything.

## Comparison

| | tree-of-thought-skill | adhd |
|---|---|---|
| Branches | Plain completions, no tools | Claude Agent SDK sessions |
| Vendors | Anthropic or any OpenAI-compatible endpoint, including local | Claude only (cross-LLM support requested in its issue #53) |
| Critic at many branches | Chunks of 6 plus a final round | Critic context overload reported in its issue #48 |
| Scoring | Weights and trap rules in `scoring.json` | Pluggable scorers requested in its issue #47 |
| Maturity | New, v0.1 | Established, with adopters and frame packs |

[UditAkhourii/adhd](https://github.com/UditAkhourii/adhd) deserves credit for the frame idea. Pick it if you want its paper-backed Claude Agent SDK engine and its ecosystem. Details: [docs/vs-adhd.md](docs/vs-adhd.md).

No quality benchmark has been run for this project yet. Results: not yet run.

## FAQ

- [What is tree-of-thought prompting and when does it beat chain-of-thought?](docs/faq/what-is-tree-of-thought.md)
- [How do I brainstorm design options with an AI agent?](docs/faq/brainstorm-with-an-agent.md)
- [How do I run tree-of-thought with Ollama?](docs/faq/run-with-ollama.md)
- [Why use a different model as the critic?](docs/faq/different-critic-model.md)
- [How much does a tree-of-thought run cost?](docs/faq/cost.md)

## Development

```bash
npm ci
npm test          # node:test, network is mocked
npm run typecheck
npm run lint
npm run build && npm run smoke
```

## License

MIT
