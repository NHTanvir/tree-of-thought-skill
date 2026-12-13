import { BudgetExceeded } from "./budget.ts";
import { callModel, type RunContext } from "./context.ts";
import type { Frame } from "./frames.ts";
import { extractJson } from "./json.ts";

export interface Idea {
	id: string;
	frame: string;
	title: string;
	idea: string;
	why: string;
}

export const DIVERGE_SYSTEM =
	"You generate ideas through one thinking frame only. You have no tools and no other context. " +
	'Reply with JSON only: {"ideas":[{"title":"...","idea":"...","why":"..."}]} with 2 to 4 ideas. ' +
	"title is at most 8 words, idea is 1 to 3 sentences, why says what this frame reveals.";

export function divergePrompt(problem: string, frame: Frame): string {
	return `Frame: ${frame.name}\n${frame.lens}\n\nProblem:\n${problem}\n\nStay inside the frame. Be concrete.`;
}

export function parseIdeas(text: string, frame: Frame): Idea[] {
	const data = extractJson(text) as { ideas?: unknown };
	if (!data || !Array.isArray(data.ideas) || data.ideas.length === 0) {
		throw new Error('reply has no "ideas" array');
	}
	return data.ideas.map((raw, i) => {
		const r = raw as Record<string, unknown>;
		for (const key of ["title", "idea", "why"]) {
			if (typeof r?.[key] !== "string" || !(r[key] as string).trim()) {
				throw new Error(`idea ${i + 1} is missing "${key}"`);
			}
		}
		return {
			id: `${frame.id}-${i + 1}`,
			frame: frame.id,
			title: (r.title as string).trim(),
			idea: (r.idea as string).trim(),
			why: (r.why as string).trim(),
		};
	});
}

export async function divergeFrame(ctx: RunContext, problem: string, frame: Frame): Promise<Idea[]> {
	const prompt = divergePrompt(problem, frame);
	const first = await callModel(ctx, ctx.generator, `diverge:${frame.id}`, DIVERGE_SYSTEM, prompt);
	try {
		return parseIdeas(first, frame);
	} catch (err) {
		const reason = err instanceof Error ? err.message : String(err);
		const repair = `${prompt}\n\nYour last reply was not valid (${reason}). Reply with the JSON object only.`;
		try {
			const second = await callModel(ctx, ctx.generator, `repair:${frame.id}`, DIVERGE_SYSTEM, repair);
			return parseIdeas(second, frame);
		} catch (err2) {
			if (err2 instanceof BudgetExceeded) throw err2;
			ctx.notes.push(`dropped frame ${frame.id}: ${err2 instanceof Error ? err2.message : String(err2)}`);
			return [];
		}
	}
}

export async function divergeAll(ctx: RunContext, problem: string, frames: Frame[], concurrency = 4): Promise<Idea[]> {
	const results: Idea[][] = new Array(frames.length);
	let next = 0;
	let failure: unknown;
	const worker = async () => {
		while (failure === undefined && next < frames.length) {
			const i = next++;
			try {
				results[i] = await divergeFrame(ctx, problem, frames[i]);
			} catch (err) {
				failure ??= err;
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(concurrency, frames.length) }, worker));
	const ideas = results.filter(Boolean).flat();
	if (failure !== undefined) {
		if (failure instanceof BudgetExceeded && ideas.length > 0) {
			ctx.notes.push(`diverge stopped early: ${failure.message}`);
			return ideas;
		}
		throw failure;
	}
	return ideas;
}
