export interface Weights {
	feasibility: number;
	novelty: number;
	fit: number;
	risk: number;
}

export interface TrapRule {
	pattern: string;
	reason: string;
}

export interface ScoringConfig {
	weights: Weights;
	traps: TrapRule[];
}

export interface Scores {
	feasibility: number;
	novelty: number;
	fit: number;
	risk: number;
}

export const DEFAULT_SCORING: ScoringConfig = {
	weights: { feasibility: 1, novelty: 1, fit: 1.5, risk: 1 },
	traps: [],
};

const KEYS = ["feasibility", "novelty", "fit", "risk"] as const;

export function validateScoring(input: unknown): ScoringConfig {
	if (!input || typeof input !== "object") throw new Error("scoring config must be an object");
	const obj = input as Record<string, unknown>;
	const w = (obj.weights ?? {}) as Record<string, unknown>;
	const weights = { ...DEFAULT_SCORING.weights };
	for (const key of Object.keys(w)) {
		if (!(KEYS as readonly string[]).includes(key)) throw new Error(`unknown weight "${key}"`);
		const v = w[key];
		if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
			throw new Error(`weight "${key}" must be a non-negative number`);
		}
		weights[key as keyof Weights] = v;
	}
	const rawTraps = obj.traps ?? [];
	if (!Array.isArray(rawTraps)) throw new Error('"traps" must be an array');
	const traps = rawTraps.map((t, i) => {
		const r = t as Record<string, unknown>;
		if (typeof r?.pattern !== "string" || !r.pattern) throw new Error(`trap ${i + 1} needs a "pattern"`);
		if (typeof r.reason !== "string" || !r.reason.trim()) throw new Error(`trap ${i + 1} needs a "reason"`);
		new RegExp(r.pattern, "i");
		return { pattern: r.pattern, reason: r.reason.trim() };
	});
	return { weights, traps };
}

export function weightedTotal(scores: Scores, weights: Weights): number {
	const total =
		scores.feasibility * weights.feasibility +
		scores.novelty * weights.novelty +
		scores.fit * weights.fit -
		scores.risk * weights.risk;
	return Math.round(total * 100) / 100;
}

export function matchTrapRules(text: string, rules: TrapRule[]): TrapRule | undefined {
	return rules.find((r) => new RegExp(r.pattern, "i").test(text));
}
