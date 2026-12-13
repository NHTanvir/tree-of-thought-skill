# How much does a tree-of-thought run cost?

It depends on your model prices, so the CLI reports calls and tokens instead of money.

With the defaults (6 frames, up to 4 ideas per frame) a run plans:

- 6 diverge calls, one per frame
- up to 4 critic calls, one per chunk of 6 ideas
- 1 final ranking call
- 3 deepen calls

That is 14 calls, plus at most one repair call for each reply that fails to parse.

## See the plan before spending

```bash
npx tree-of-thought-skill "<problem>" --model <id> --dry-run
```

`--dry-run` prints the call plan and the worst-case output tokens and sends nothing.

## Hard caps

- `--max-calls N` — the run never sends more than N requests.
- `--max-output-tokens N` — total output tokens for the whole run; each request's `max_tokens` shrinks to fit what is left.
- `--call-tokens N` — the largest `max_tokens` any single request may ask for.

When a cap is hit the CLI stops, writes a partial report marked as partial, and exits with code 3.

Every request and response, with its `usage` numbers, is saved in `runs/<id>.json`, so you can compute the exact cost afterwards.
