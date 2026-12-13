import assert from "node:assert/strict";
import { test } from "node:test";
import { createBudget, planCalls } from "../src/budget.ts";
import type { RunContext } from "../src/context.ts";
import { chunk, critique, parseCritique } from "../src/critic.ts";
import { dedupe, jaccard, tokens } from "../src/dedupe.ts";
import { divergeAll, type Idea, parseIdeas } from "../src/diverge.ts";
import { FRAMES, selectFrames } from "../src/frames.ts";
import { DEFAULT_SCORING, validateScoring, weightedTotal } from "../src/scoring.ts";
import { autoReply, criticReply, ideasReply, scriptedProvider } from "./helpers.ts";

function ctxWith(reply = autoReply, maxCalls = 100) {
	const gen = scriptedProvider("gen", reply);
	const crit = scriptedProvider("crit", reply);
	const ctx: RunContext = {
		generator: gen.provider,
		critic: crit.provider,
		budget: createBudget({ maxCalls, maxOutputTokens: 1_000_000, perCallTokens: 500 }),
		calls: [],
		notes: [],
	};
	return { ctx, gen, crit };
}

function makeIdeas(n: number): Idea[] {
	return Array.from({ length: n }, (_, i) => ({
		id: `f-${i}`,
		frame: "f",
		title: `idea${i} alpha${i}`,
		idea: `distinct${i} words${i} here${i}`,
		why: "w",
	}));
}

test("seeded frame selection is stable", () => {
	const a = selectFrames(5, 42).map((f) => f.id);
	const b = selectFrames(5, 42).map((f) => f.id);
	assert.deepEqual(a, b);
	assert.equal(new Set(a).size, 5);
	assert.notDeepEqual(
		selectFrames(8, 1).map((f) => f.id),
		selectFrames(8, 2).map((f) => f.id),
	);
	assert.equal(selectFrames(99, 1).length, FRAMES.length);
	assert.equal(FRAMES.length, 8);
});

test("diverge requests are isolated", async () => {
	const { ctx, gen } = ctxWith();
	const frames = selectFrames(4, 7);
	await divergeAll(ctx, "PROBLEM-TEXT", frames);
	assert.equal(gen.requests.length, 4);
	for (const r of gen.requests) {
		const own = frames.filter((f) => r.prompt.includes(f.lens));
		assert.equal(own.length, 1, "each request holds exactly one frame");
		assert.ok(r.prompt.includes("PROBLEM-TEXT"));
		assert.ok(!/- id:/.test(r.prompt), "no other ideas leak in");
	}
});

test("bad JSON gets one repair, then the branch is dropped", async () => {
	const { ctx, gen } = ctxWith(() => "not json at all");
	const ideas = await divergeAll(ctx, "p", selectFrames(1, 1));
	assert.equal(ideas.length, 0);
	assert.equal(gen.requests.length, 2);
	assert.match(ctx.notes[0], /dropped frame/);
});

test("parseIdeas accepts fenced JSON and assigns ids", () => {
	const frame = FRAMES[0];
	const ideas = parseIdeas(`Sure:\n\`\`\`json\n${ideasReply("x", 2)}\n\`\`\``, frame);
	assert.equal(ideas.length, 2);
	assert.equal(ideas[0].id, `${frame.id}-1`);
});

test("dedupe merges near duplicates", () => {
	const ideas: Idea[] = [
		{
			id: "a-1",
			frame: "a",
			title: "Cache results in Redis",
			idea: "Cache API results in Redis for five minutes.",
			why: "",
		},
		{
			id: "b-1",
			frame: "b",
			title: "Cache results in Redis",
			idea: "Cache the API results in Redis for 5 minutes.",
			why: "",
		},
		{
			id: "c-1",
			frame: "c",
			title: "Delete the endpoint",
			idea: "Remove the endpoint and serve a static file.",
			why: "",
		},
	];
	const r = dedupe(ideas);
	assert.deepEqual(
		r.kept.map((i) => i.id),
		["a-1", "c-1"],
	);
	assert.equal(r.merged[0].droppedId, "b-1");
	assert.equal(jaccard(tokens("cache redis"), tokens("")), 0);
});

test("critic chunks at most 6", async () => {
	const { ctx, crit } = ctxWith();
	const res = await critique(ctx, "p", makeIdeas(30), DEFAULT_SCORING);
	assert.equal(res.chunks, 5);
	const stages = ctx.calls.map((c) => c.stage);
	assert.equal(stages.filter((s) => s.startsWith("critic:")).length, 5);
	assert.equal(stages.filter((s) => s === "final").length, 1);
	for (const r of crit.requests) assert.ok([...r.prompt.matchAll(/- id:/g)].length <= 6);
	assert.equal(chunk([1, 2, 3, 4, 5, 6, 7]).length, 2);
	assert.equal(res.finalists.length, 5);
	assert.deepEqual(
		res.ranked.slice(0, 5).map((r) => r.id),
		[...res.finalists].reverse(),
	);
});

test("trap without reason rejected", () => {
	assert.throws(
		() => parseCritique(JSON.stringify({ scores: [], traps: [{ id: "x", trap: true }] }), ["x"]),
		/no reason/,
	);
	const ok = parseCritique(JSON.stringify({ scores: [], traps: [{ id: "x", trap: true, reason: "fails at scale" }] }), [
		"x",
	]);
	assert.equal(ok.traps.get("x"), "fails at scale");
});

test("traps are pulled out of the ranking with their reason", async () => {
	const reply = (req: { system: string; prompt: string }) =>
		req.system.startsWith("You are a strict critic")
			? criticReply(req.prompt, {}, [{ id: "f-0", trap: true, reason: "looks cheap, breaks on retry" }])
			: autoReply(req as never);
	const { ctx } = ctxWith(reply);
	const scoring = validateScoring({ traps: [{ pattern: "alpha1\\b", reason: "rule says no" }] });
	const res = await critique(ctx, "p", makeIdeas(4), scoring);
	assert.deepEqual(
		res.traps.map((t) => [t.id, t.trap?.source]),
		[
			["f-0", "critic"],
			["f-1", "rule"],
		],
	);
	assert.ok(res.ranked.every((r) => !r.trap));
});

test("custom weights change ranking", async () => {
	const reply = (req: { system: string; prompt: string }) =>
		criticReply(req.prompt, {
			"f-0": { feasibility: 9, novelty: 2, fit: 5, risk: 2 },
			"f-1": { feasibility: 3, novelty: 9, fit: 5, risk: 2 },
		});
	const ideas = makeIdeas(2);
	const a = await critique(ctxWith(reply).ctx, "p", ideas, validateScoring({ weights: { feasibility: 3 } }));
	const b = await critique(ctxWith(reply).ctx, "p", ideas, validateScoring({ weights: { novelty: 3 } }));
	assert.equal(a.ranked[0].id, "f-0");
	assert.equal(b.ranked[0].id, "f-1");
	assert.equal(
		weightedTotal({ feasibility: 1, novelty: 1, fit: 1, risk: 1 }, { feasibility: 1, novelty: 1, fit: 1, risk: 1 }),
		2,
	);
});

test("scoring config is validated", () => {
	assert.throws(() => validateScoring({ weights: { speed: 1 } }), /unknown weight/);
	assert.throws(() => validateScoring({ weights: { fit: -1 } }), /non-negative/);
	assert.throws(() => validateScoring({ traps: [{ pattern: "x" }] }), /reason/);
});

test("planCalls counts every stage", () => {
	const p = planCalls(6, 4, 1000);
	assert.deepEqual([p.diverge, p.critic, p.final, p.deepen, p.total], [6, 4, 1, 3, 14]);
	assert.equal(p.worstCaseOutputTokens, 14000);
});
