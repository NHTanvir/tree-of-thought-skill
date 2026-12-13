import { BudgetExceeded } from "./budget.ts";
import { callModel, type RunContext } from "./context.ts";
import type { Idea } from "./diverge.ts";
import { extractJson } from "./json.ts";
import { ProviderError } from "./providers.ts";
import { matchTrapRules, type Scores, type ScoringConfig, weightedTotal } from "./scoring.ts";

export const CHUNK_SIZE = 6;

export interface Trap {
	reason: string;
	source: "critic" | "rule";
}

export interface ScoredIdea extends Idea {
	scores: Scores;
	total: number;
	trap?: Trap;
	chunk: number;
}

export interface CriticResult {
	ranked: ScoredIdea[];
	traps: ScoredIdea[];
	finalists: string[];
	chunks: number;
}

export const CRITIC_SYSTEM =
	"You are a strict critic. You have no tools. Score each idea from 1 to 10 on feasibility, novelty, fit " +
	"(how well it solves the stated problem) and risk (10 = very risky). Flag an idea as a trap when it looks " +
	"attractive but would fail or backfire; every trap needs a one-sentence reason. Reply with JSON only: " +
	'{"scores":[{"id":"...","feasibility":0,"novelty":0,"fit":0,"risk":0}],"traps":[{"id":"...","trap":true,"reason":"..."}]}';

export const FINAL_SYSTEM =
	"You are the final judge. You have no tools. Compare the finalists pair by pair against the problem, " +
	'then reply with JSON only: {"ranking":["best-id","next-id",...],"notes":"one sentence"}. Include every id once.';

export function chunk<T>(items: T[], size = CHUNK_SIZE): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

function describe(ideas: Idea[]): string {
	return ideas.map((i) => `- id: ${i.id}\n  title: ${i.title}\n  idea: ${i.idea}`).join("\n");
}

export function criticPrompt(problem: string, ideas: Idea[]): string {
	return `Problem:\n${problem}\n\nIdeas:\n${describe(ideas)}`;
}

export interface ParsedCritique {
	scores: Map<string, Scores>;
	traps: Map<string, string>;
}

function score(v: unknown, field: string, id: string): number {
	if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`score "${field}" for ${id} is not a number`);
	return Math.max(0, Math.min(10, v));
}

export function parseCritique(text: string, ids: string[]): ParsedCritique {
	const data = extractJson(text) as Record<string, unknown>;
	if (!data || !Array.isArray(data.scores)) throw new Error('reply has no "scores" array');
	const known = new Set(ids);
	const scores = new Map<string, Scores>();
	for (const raw of data.scores) {
		const r = raw as Record<string, unknown>;
		const id = String(r?.id ?? "");
		if (!known.has(id)) continue;
		scores.set(id, {
			feasibility: score(r.feasibility, "feasibility", id),
			novelty: score(r.novelty, "novelty", id),
			fit: score(r.fit, "fit", id),
			risk: score(r.risk, "risk", id),
		});
	}
	const traps = new Map<string, string>();
	for (const raw of Array.isArray(data.traps) ? data.traps : []) {
		const r = raw as Record<string, unknown>;
		const id = String(r?.id ?? "");
		if (!known.has(id) || r.trap === false) continue;
		if (typeof r.reason !== "string" || !r.reason.trim()) {
			throw new Error(`trap flag for ${id} has no reason`);
		}
		traps.set(id, r.reason.trim());
	}
	return { scores, traps };
}

export function parseRanking(text: string, ids: string[]): string[] {
	const data = extractJson(text) as Record<string, unknown>;
	if (!data || !Array.isArray(data.ranking)) throw new Error('reply has no "ranking" array');
	const known = new Set(ids);
	const seen = new Set<string>();
	for (const id of data.ranking.map(String)) if (known.has(id)) seen.add(id);
	return [...seen];
}

const ZERO: Scores = { feasibility: 0, novelty: 0, fit: 0, risk: 0 };

async function critiqueChunk(
	ctx: RunContext,
	problem: string,
	ideas: Idea[],
	index: number,
): Promise<ParsedCritique | undefined> {
	const ids = ideas.map((i) => i.id);
	const prompt = criticPrompt(problem, ideas);
	const first = await callModel(ctx, ctx.critic, `critic:${index + 1}`, CRITIC_SYSTEM, prompt);
	try {
		return parseCritique(first, ids);
	} catch (err) {
		const reason = err instanceof Error ? err.message : String(err);
		const second = await callModel(
			ctx,
			ctx.critic,
			`critic-repair:${index + 1}`,
			CRITIC_SYSTEM,
			`${prompt}\n\nYour last reply was rejected (${reason}). Reply with the JSON object only.`,
		);
		try {
			return parseCritique(second, ids);
		} catch (err2) {
			ctx.notes.push(`chunk ${index + 1} left unscored: ${err2 instanceof Error ? err2.message : String(err2)}`);
			return undefined;
		}
	}
}

function byTotal(a: ScoredIdea, b: ScoredIdea): number {
	return b.total - a.total || a.id.localeCompare(b.id);
}

export async function critique(
	ctx: RunContext,
	problem: string,
	ideas: Idea[],
	scoring: ScoringConfig,
): Promise<CriticResult> {
	const chunks = chunk(ideas);
	const scored: ScoredIdea[] = [];
	for (let c = 0; c < chunks.length; c++) {
		let parsed: ParsedCritique | undefined;
		try {
			parsed = await critiqueChunk(ctx, problem, chunks[c], c);
		} catch (err) {
			if (!(err instanceof BudgetExceeded)) throw err;
			ctx.notes.push(`chunk ${c + 1} left unscored: ${err.message}`);
		}
		for (const idea of chunks[c]) {
			const scores = parsed?.scores.get(idea.id) ?? ZERO;
			const s: ScoredIdea = { ...idea, scores, total: weightedTotal(scores, scoring.weights), chunk: c + 1 };
			const rule = matchTrapRules(`${idea.title} ${idea.idea}`, scoring.traps);
			const criticReason = parsed?.traps.get(idea.id);
			if (criticReason) s.trap = { reason: criticReason, source: "critic" };
			else if (rule) s.trap = { reason: rule.reason, source: "rule" };
			scored.push(s);
		}
	}
	const traps = scored.filter((s) => s.trap);
	const clean = scored.filter((s) => !s.trap).sort(byTotal);
	const winners: ScoredIdea[] = [];
	for (let c = 1; c <= chunks.length; c++) {
		const best = clean.find((s) => s.chunk === c);
		if (best) winners.push(best);
	}
	const finalists = winners.sort(byTotal).slice(0, CHUNK_SIZE);
	let order: string[] = [];
	if (chunks.length > 1 && finalists.length > 1) {
		try {
			const text = await callModel(ctx, ctx.critic, "final", FINAL_SYSTEM, criticPrompt(problem, finalists));
			order = parseRanking(
				text,
				finalists.map((f) => f.id),
			);
		} catch (err) {
			if (err instanceof ProviderError) throw err;
			ctx.notes.push(`final round skipped: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
	const byId = new Map(clean.map((s) => [s.id, s]));
	const head = order.map((id) => byId.get(id)).filter((s): s is ScoredIdea => Boolean(s));
	const rest = clean.filter((s) => !order.includes(s.id));
	return { ranked: [...head, ...rest], traps, finalists: finalists.map((f) => f.id), chunks: chunks.length };
}
