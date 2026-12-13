export class BudgetExceeded extends Error {
	constructor(message: string) {
		super(message);
		this.name = "BudgetExceeded";
	}
}

export interface BudgetOptions {
	maxCalls: number;
	maxOutputTokens: number;
	perCallTokens: number;
}

export interface Budget {
	readonly options: BudgetOptions;
	calls: number;
	outputTokens: number;
	hit: boolean;
	reserve(): number;
	record(outputTokens: number): void;
}

const MIN_CALL_TOKENS = 64;

export function createBudget(options: BudgetOptions): Budget {
	return {
		options,
		calls: 0,
		outputTokens: 0,
		hit: false,
		reserve() {
			const remaining = options.maxOutputTokens - this.outputTokens;
			if (this.calls >= options.maxCalls || remaining < MIN_CALL_TOKENS) {
				this.hit = true;
				throw new BudgetExceeded(
					`budget reached: ${this.calls}/${options.maxCalls} calls, ${this.outputTokens}/${options.maxOutputTokens} output tokens`,
				);
			}
			this.calls++;
			return Math.min(options.perCallTokens, remaining);
		},
		record(outputTokens) {
			this.outputTokens += Math.max(0, outputTokens);
		},
	};
}

export interface CallPlan {
	diverge: number;
	critic: number;
	final: number;
	deepen: number;
	total: number;
	worstCaseOutputTokens: number;
}

export function planCalls(frames: number, ideasPerFrame: number, perCallTokens: number, chunkSize = 6): CallPlan {
	const ideas = frames * ideasPerFrame;
	const critic = Math.ceil(ideas / chunkSize);
	const final = critic > 1 ? 1 : 0;
	const deepen = Math.min(3, ideas);
	const total = frames + critic + final + deepen;
	return { diverge: frames, critic, final, deepen, total, worstCaseOutputTokens: total * perCallTokens };
}
