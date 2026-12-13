---
name: tree-of-thought
description: Divergent ideation for open-ended decisions. Fans out isolated ideas through different thinking frames, scores them with a separate critic that names the traps, and deepens the top three. Use for design choices, architecture options, naming, fuzzy debugging hypotheses, and any "give me a few ways to..." request. Do not use for tasks with one obvious correct answer.
---

# Tree-of-thought

One line of reasoning anchors on its first idea. This skill avoids that by generating ideas in **isolated branches**, each forced through a different frame, and judging them in a **separate pass** that never generated anything.

## When to use

Use it when the user:

- asks for options, alternatives, approaches or "a few ways to" do something
- faces a design or architecture decision with real trade-offs
- needs a name, an API shape, a data model or a migration strategy
- is debugging something fuzzy and needs several competing hypotheses
- says "brainstorm", "think wider", "what am I missing" or "tree of thought"

Skip it when:

- the task has one clearly correct answer (fix this typo, run this command)
- the user already chose an approach and wants it built
- the answer is a lookup (an API signature, a config value)

## Pick a mode

1. **CLI mode** — if `TOT_API_KEY`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` is set, or a local OpenAI-compatible server is running (for example Ollama on `http://localhost:11434/v1`), run the CLI. It makes plain text completions with no tools, enforces a budget and writes an auditable run file.
2. **Subagent mode** — otherwise, run the same protocol with your own subagents. No key is needed.

### CLI mode

Always print the plan first, then run:

```bash
npx tree-of-thought-skill "<problem>" --model <generator> --critic-model <critic> --dry-run
npx tree-of-thought-skill "<problem>" --model <generator> --critic-model <critic> --max-calls 20
```

- Prefer a critic from a different model family than the generator; it shares fewer blind spots.
- For a local run: `--base-url http://localhost:11434/v1 --model <local-model>`.
- Exit code 3 means the budget stopped the run; the partial report is still valid, say so to the user.
- The report is in `runs/<id>.md` and the full request log in `runs/<id>.json`. Show the user the top picks and the traps, not the whole file.

### Subagent mode

Follow these steps in order. Do not skip the isolation rules; they are the point.

**Step 1 — State the problem.** Write the problem in 1 to 3 sentences, including hard constraints (language, budget, deadline, existing systems). This exact text goes to every branch.

**Step 2 — Choose 4 to 6 frames** from this list. Pick ones that pull in different directions.

| Frame | Lens |
|---|---|
| Inversion | How would we guarantee the worst outcome? Reverse each step into an idea. |
| Delete it | Assume the best answer removes the thing, the step or the requirement. What survives? |
| 10x scale | Ten times the users, data or traffic. Only ideas that still hold count. |
| Adversary | An attacker, hostile reviewer or careless user. Design ideas that survive them. |
| Analogy | Borrow a proven mechanism from an unrelated field. |
| User in a hurry | The user has ten seconds and no patience. What do they actually need? |
| Cost first | Money, time and maintenance are the only metrics. Cheapest idea that works. |
| Time travel | Two years later this choice is praised or regretted. Work back from both. |

**Step 3 — Diverge in isolation.** Start **one fresh subagent per frame**, in parallel if you can. Each subagent receives only:

```
Frame: <name>
<lens>

Problem:
<problem text from step 1>

Stay inside the frame. Be concrete. Reply with JSON only:
{"ideas":[{"title":"<at most 8 words>","idea":"<1-3 sentences>","why":"<what this frame reveals>"}]}
Give 2 to 4 ideas. Do not read files, run commands or use tools.
```

Rules:

- Never paste one branch's output into another branch.
- Never include your own preferred answer in the prompt.
- Tell branches not to use tools. Ideation needs no file access and no permissions.
- If a branch replies with broken JSON, ask it once to fix the format. If it fails again, drop that branch and note it.

**Step 4 — Merge near-duplicates.** Before judging, merge ideas that say the same thing in different words. Keep the clearer one and note the merge.

**Step 5 — Critique in a fresh context.** Start a new subagent as the critic. It must not be one of the branch subagents. Give it the problem and **at most 6 ideas at a time**:

```
You are a strict critic. Score each idea from 1 to 10 on:
- feasibility: can this team build it with what they have?
- novelty: is it more than the obvious default?
- fit: does it actually solve the stated problem?
- risk: how likely is it to fail or backfire? (10 = very risky)
Flag an idea as a trap when it looks attractive but would fail. Every trap needs a one-sentence reason.
Reply with JSON only:
{"scores":[{"id":"...","feasibility":0,"novelty":0,"fit":0,"risk":0}],"traps":[{"id":"...","trap":true,"reason":"..."}]}
```

- Total = feasibility + novelty + 1.5 x fit - risk, unless the user gave other weights.
- A trap flag without a reason does not count. Ask for the reason or ignore the flag.
- With more than 6 ideas, score them in chunks of 6, take the best non-trap idea from each chunk, then run one final round where the critic compares those winners pair by pair and returns a ranking.

**Step 6 — Deepen the top 3.** For each of the three best non-trap ideas, ask a subagent for 3 to 6 plan steps, 2 to 4 risks with mitigations, and one first step the user can take today.

**Step 7 — Report.** Use the format below.

## Report format

```markdown
## Top picks
### 1. <title>
<idea> — frame: <frame>, score: <total>
**Plan:** 1. ... 2. ... 3. ...
**Risks:** - ... - ...
**First step:** ...
(repeat for 2 and 3)

## Shortlist
| # | Idea | Frame | Feas. | Novel | Fit | Risk | Total |

## Traps
- **<title>** (<frame>): <reason>

## Frame coverage
- <frame>: <n> ideas, <k> on the shortlist
```

End with one sentence that recommends a pick and says what would change the recommendation. Do not invent scores you did not get from the critic.

## Good practice

- Ask a clarifying question first only if a missing constraint would change every idea (for example "must this run offline?").
- Keep the generator and the critic separate. The model that wrote an idea should not judge it.
- A frame that produced nothing useful is still a result: it tells the user that direction is a dead end.
- If the user pushes back on all three picks, rerun with different frames rather than polishing the same ones.
