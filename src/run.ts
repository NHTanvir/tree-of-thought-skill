import { BudgetExceeded, createBudget } from "./budget.ts";
import type { CallRecord, RunContext } from "./context.ts";
import { critique, type ScoredIdea } from "./critic.ts";
import { dedupe } from "./dedupe.ts";
import { type Deepened, deepen } from "./deepen.ts";
import { divergeAll, type Idea } from "./diverge.ts";
import { selectFrames } from "./frames.ts";
import type { Provider } from "./providers.ts";
import type { ScoringConfig } from "./scoring.ts";

export interface RunOptions {
	problem: string;
	generator: Provider;
	critic: Provider;
	frames: number;
	seed: number;
	scoring: ScoringConfig;
	maxCalls: number;
	maxOutputTokens: number;
	perCallTokens: number;
	concurrency?: number;
	id?: string;
}

export interface RunResult {
	id: string;
	problem: string;
	seed: number;
	generatorModel: string;
	criticModel: string;
	frames: string[];
	ideas: Idea[];
	merged: { keptId: string; droppedId: string; similarity: number }[];
	ranked: ScoredIdea[];
	traps: ScoredIdea[];
	finalists: string[];
	picks: ScoredIdea[];
	deepened: Deepened[];
	calls: CallRecord[];
	notes: string[];
	partial: boolean;
	scoring: ScoringConfig;
}

export async function runTree(opts: RunOptions): Promise<RunResult> {
	const budget = createBudget({
		maxCalls: opts.maxCalls,
		maxOutputTokens: opts.maxOutputTokens,
		perCallTokens: opts.perCallTokens,
	});
	const ctx: RunContext = { generator: opts.generator, critic: opts.critic, budget, calls: [], notes: [] };
	const frames = selectFrames(opts.frames, opts.seed);
	const result: RunResult = {
		id: opts.id ?? `${new Date().toISOString().replace(/[:.]/g, "-")}-s${opts.seed}`,
		problem: opts.problem,
		seed: opts.seed,
		generatorModel: opts.generator.model,
		criticModel: opts.critic.model,
		frames: frames.map((f) => f.id),
		ideas: [],
		merged: [],
		ranked: [],
		traps: [],
		finalists: [],
		picks: [],
		deepened: [],
		calls: ctx.calls,
		notes: ctx.notes,
		partial: false,
		scoring: opts.scoring,
	};
	try {
		result.ideas = await divergeAll(ctx, opts.problem, frames, opts.concurrency ?? 4);
		const { kept, merged } = dedupe(result.ideas);
		result.merged = merged;
		const c = await critique(ctx, opts.problem, kept, opts.scoring);
		result.ranked = c.ranked;
		result.traps = c.traps;
		result.finalists = c.finalists;
		result.picks = c.ranked.slice(0, 3);
		result.deepened = await deepen(ctx, opts.problem, result.picks);
	} catch (err) {
		if (!(err instanceof BudgetExceeded)) throw err;
		ctx.notes.push(err.message);
	}
	result.partial = budget.hit;
	return result;
}
