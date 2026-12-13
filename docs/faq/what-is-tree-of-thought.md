# What is tree-of-thought prompting and when does it beat chain-of-thought?

Chain-of-thought asks a model to reason step by step along one path. Tree-of-thought explores several paths, judges them, and keeps going only with the promising ones.

One path anchors on its first idea. If that idea is mediocre, every later step polishes something mediocre. Branching first and judging later gives you real alternatives to compare.

## When it helps

- Open questions with several reasonable answers: design choices, naming, architecture, product ideas.
- Fuzzy debugging, where you want competing hypotheses before you start testing one.
- Decisions where a hidden trap is expensive, because a separate critic is asked to name traps.

## When it does not

- Tasks with one correct answer, such as fixing a typo or looking up an API.
- Tasks where you already know the approach and only need it built.

## How this project does it

1. Pick 4 to 8 frames (inversion, delete it, 10x scale, adversary, analogy, user in a hurry, cost first, time travel).
2. Ask for ideas once per frame, in isolation, so no branch sees another.
3. Merge near-duplicates without a model call (token overlap).
4. Score ideas in chunks of at most 6, flag traps with reasons, then run a final ranking among chunk winners.
5. Deepen the top three into a plan, risks and a first step.
