import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CompletionRequest, Provider } from "../src/providers.ts";

export function fixture(name: string): unknown {
	return JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", "responses", name), "utf8"));
}

export interface FetchCall {
	url: string;
	init: RequestInit;
	body: any;
}

export function fakeFetch(responses: Array<{ status: number; json?: unknown; text?: string }>) {
	const calls: FetchCall[] = [];
	const impl = (async (url: string, init: RequestInit) => {
		calls.push({ url, init, body: JSON.parse(String(init.body)) });
		const r = responses[Math.min(calls.length - 1, responses.length - 1)];
		return new Response(r.json !== undefined ? JSON.stringify(r.json) : (r.text ?? ""), { status: r.status });
	}) as unknown as typeof fetch;
	return { impl, calls };
}

let counter = 0;

export function ideasReply(frame: string, n = 3): string {
	const words = ["cache", "queue", "shard", "retry", "probe", "lease", "batch", "stream"];
	const ideas = Array.from({ length: n }, (_, i) => {
		const w = `${words[(counter + i) % words.length]}${counter}x${i}`;
		return { title: `${frame} ${w}`, idea: `${w} ${w}a ${w}b approach`, why: "frame says so" };
	});
	counter++;
	return JSON.stringify({ ideas });
}

export function criticReply(
	prompt: string,
	overrides: Record<string, Record<string, number>> = {},
	traps: unknown[] = [],
) {
	const ids = [...prompt.matchAll(/- id: (\S+)/g)].map((m) => m[1]);
	return JSON.stringify({
		scores: ids.map((id, i) => ({ id, feasibility: 5 + (i % 3), novelty: 5, fit: 6, risk: 3, ...overrides[id] })),
		traps,
	});
}

export function scriptedProvider(model: string, reply: (req: CompletionRequest) => string) {
	const requests: CompletionRequest[] = [];
	const provider: Provider = {
		kind: "openai",
		model,
		async complete(req) {
			requests.push(req);
			const text = reply(req);
			return { text, usage: { inputTokens: 10, outputTokens: 50 }, request: { ...req }, response: { text } };
		},
	};
	return { provider, requests };
}

export function autoReply(req: CompletionRequest): string {
	if (req.system.startsWith("You generate ideas")) {
		const frame = req.prompt.match(/^Frame: (.+)$/m)?.[1] ?? "x";
		return ideasReply(frame.replace(/\s+/g, "-").toLowerCase());
	}
	if (req.system.startsWith("You are a strict critic")) return criticReply(req.prompt);
	if (req.system.startsWith("You are the final judge")) {
		const ids = [...req.prompt.matchAll(/- id: (\S+)/g)].map((m) => m[1]);
		return JSON.stringify({ ranking: ids.reverse(), notes: "ok" });
	}
	return JSON.stringify({ plan: ["a", "b", "c"], risks: ["r1", "r2"], firstStep: "start" });
}
