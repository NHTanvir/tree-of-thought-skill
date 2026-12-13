import { BudgetExceeded } from "./budget.ts";
import { callModel, type RunContext } from "./context.ts";
import type { ScoredIdea } from "./critic.ts";
import { extractJson } from "./json.ts";

export interface Deepened {
	id: string;
	plan: string[];
	risks: string[];
	firstStep: string;
}

export const DEEPEN_SYSTEM =
	"You turn one chosen idea into an actionable outline. You have no tools. Reply with JSON only: " +
	'{"plan":["step", "..."],"risks":["risk and mitigation", "..."],"firstStep":"one thing to do today"}. ' +
	"Use 3 to 6 plan steps and 2 to 4 risks.";

function strings(v: unknown, field: string): string[] {
	if (!Array.isArray(v) || v.length === 0) throw new Error(`"${field}" must be a non-empty array`);
	return v.map((x) => String(x).trim()).filter(Boolean);
}

export function parseDeepened(text: string, id: string): Deepened {
	const data = extractJson(text) as Record<string, unknown>;
	if (typeof data?.firstStep !== "string" || !data.firstStep.trim()) throw new Error('"firstStep" is missing');
	return {
		id,
		plan: strings(data.plan, "plan"),
		risks: strings(data.risks, "risks"),
		firstStep: data.firstStep.trim(),
	};
}

export async function deepen(ctx: RunContext, problem: string, picks: ScoredIdea[]): Promise<Deepened[]> {
	const out: Deepened[] = [];
	for (const pick of picks) {
		const prompt = `Problem:\n${problem}\n\nChosen idea: ${pick.title}\n${pick.idea}\nWhy it came up: ${pick.why}`;
		try {
			const text = await callModel(ctx, ctx.generator, `deepen:${pick.id}`, DEEPEN_SYSTEM, prompt);
			out.push(parseDeepened(text, pick.id));
		} catch (err) {
			if (err instanceof BudgetExceeded) {
				ctx.notes.push(`deepen stopped: ${err.message}`);
				break;
			}
			if (err instanceof Error && err.name === "ProviderError") throw err;
			ctx.notes.push(`deepen skipped ${pick.id}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}
	return out;
}
