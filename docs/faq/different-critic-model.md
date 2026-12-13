# Why use a different model as the critic?

A model judging its own ideas tends to like them. It shares the same training data, the same habits and the same blind spots, so the traps it walked into while generating are the traps it fails to see while judging.

Using a different model family as the critic decorrelates those errors. The generator explores; the critic, which wrote none of the ideas, scores them and must give a reason for every trap it flags.

```bash
npx tree-of-thought-skill "<problem>" --model <model-from-vendor-a> --critic-model <model-from-vendor-b>
```

The critic always runs at temperature 0 so its scores are as repeatable as the provider allows.

In subagent mode the skill gets part of this benefit by running the critic in a fresh context that never saw the generation prompts.

Whether a cross-vendor critic produces better picks for your problems is an empirical question. This project has not yet run a benchmark on it.
