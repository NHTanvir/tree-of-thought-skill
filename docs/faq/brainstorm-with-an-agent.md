# How do I brainstorm design options with an AI agent?

Install the skill and ask for options in plain words:

```bash
npx skills add NHTanvir/tree-of-thought-skill
```

Then in Claude Code, Codex or another agent that loads skills:

> Give me a few ways to add rate limiting to our public API. We run Node on two servers and have Redis.

The skill tells the agent to start one fresh subagent per frame, keep them isolated, judge the results in a separate critic subagent, and report three deepened picks plus the traps it found. No API key is needed in this mode.

## Tips

- Put hard constraints in the request (language, budget, existing systems). Every branch sees the same problem text.
- Ask for "traps" explicitly if you want the critic's warnings up front.
- If none of the picks fit, ask for a rerun with different frames instead of tweaking the same three.
