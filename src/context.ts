import type { Budget } from "./budget.ts";
import type { Provider, Usage } from "./providers.ts";

export interface CallRecord {
	stage: string;
	model: string;
	request: unknown;
	response: unknown;
	usage: Usage;
}

export interface RunContext {
	generator: Provider;
	critic: Provider;
	budget: Budget;
	calls: CallRecord[];
	notes: string[];
}

export async function callModel(
	ctx: RunContext,
	provider: Provider,
	stage: string,
	system: string,
	prompt: string,
): Promise<string> {
	const maxTokens = ctx.budget.reserve();
	const result = await provider.complete({ system, prompt, maxTokens });
	ctx.budget.record(result.usage.outputTokens);
	ctx.calls.push({
		stage,
		model: provider.model,
		request: result.request,
		response: result.response,
		usage: result.usage,
	});
	return result.text;
}
