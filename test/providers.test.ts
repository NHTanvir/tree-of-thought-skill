import assert from "node:assert/strict";
import { test } from "node:test";
import { createProvider, detectKind, ProviderError } from "../src/providers.ts";
import { fakeFetch, fixture } from "./helpers.ts";

const noSleep = async () => {};
const req = { system: "sys", prompt: "hello", maxTokens: 300 };

test("anthropic request shape", async () => {
	const f = fakeFetch([{ status: 200, json: fixture("anthropic-ok.json") }]);
	const p = createProvider({ kind: "anthropic", model: "claude-x", apiKey: "k", fetchImpl: f.impl, sleep: noSleep });
	const r = await p.complete(req);
	assert.equal(f.calls[0].url, "https://api.anthropic.com/v1/messages");
	const headers = f.calls[0].init.headers as Record<string, string>;
	assert.equal(headers["x-api-key"], "k");
	assert.equal(headers["anthropic-version"], "2023-06-01");
	assert.deepEqual(f.calls[0].body.messages, [{ role: "user", content: "hello" }]);
	assert.equal(f.calls[0].body.system, "sys");
	assert.equal(f.calls[0].body.max_tokens, 300);
	assert.match(r.text, /Jittered backoff/);
	assert.deepEqual(r.usage, { inputTokens: 120, outputTokens: 45 });
});

test("openai-compatible request shape", async () => {
	const f = fakeFetch([{ status: 200, json: fixture("openai-ok.json") }]);
	const p = createProvider({
		kind: "openai",
		model: "qwen3",
		baseUrl: "http://localhost:11434/v1/",
		fetchImpl: f.impl,
		sleep: noSleep,
	});
	const r = await p.complete(req);
	assert.equal(f.calls[0].url, "http://localhost:11434/v1/chat/completions");
	assert.equal((f.calls[0].init.headers as Record<string, string>).authorization, undefined);
	assert.deepEqual(f.calls[0].body.messages, [
		{ role: "system", content: "sys" },
		{ role: "user", content: "hello" },
	]);
	assert.deepEqual(r.usage, { inputTokens: 110, outputTokens: 40 });
});

test("requests never include tools", async () => {
	for (const kind of ["anthropic", "openai"] as const) {
		const f = fakeFetch([
			{ status: 200, json: fixture(kind === "anthropic" ? "anthropic-ok.json" : "openai-ok.json") },
		]);
		await createProvider({ kind, model: "m", fetchImpl: f.impl, sleep: noSleep }).complete(req);
		for (const key of ["tools", "tool_choice", "functions", "function_call"]) {
			assert.equal(key in f.calls[0].body, false, `${kind} body has ${key}`);
		}
	}
});

test("retry on 429 then success", async () => {
	const f = fakeFetch([
		{ status: 429, text: "slow down" },
		{ status: 503, text: "busy" },
		{ status: 200, json: fixture("openai-ok.json") },
	]);
	const waits: number[] = [];
	const p = createProvider({
		kind: "openai",
		model: "m",
		fetchImpl: f.impl,
		sleep: async (ms) => {
			waits.push(ms);
		},
	});
	const r = await p.complete(req);
	assert.equal(f.calls.length, 3);
	assert.deepEqual(waits, [500, 1000]);
	assert.match(r.text, /Circuit breaker/);
});

test("non-retryable error fails fast", async () => {
	const f = fakeFetch([{ status: 401, text: "bad key" }]);
	const p = createProvider({ kind: "openai", model: "m", fetchImpl: f.impl, sleep: noSleep });
	await assert.rejects(p.complete(req), (e: unknown) => e instanceof ProviderError && e.status === 401);
	assert.equal(f.calls.length, 1);
});

test("gives up after max retries", async () => {
	const f = fakeFetch([{ status: 500, text: "down" }]);
	const p = createProvider({ kind: "openai", model: "m", fetchImpl: f.impl, sleep: noSleep, maxRetries: 2 });
	await assert.rejects(p.complete(req), ProviderError);
	assert.equal(f.calls.length, 3);
});

test("detectKind picks a provider", () => {
	assert.equal(detectKind("claude-sonnet", undefined), "anthropic");
	assert.equal(detectKind("gpt-x", undefined), "openai");
	assert.equal(detectKind("claude-sonnet", "https://openrouter.ai/api/v1"), "openai");
	assert.equal(detectKind("qwen3", undefined, "anthropic"), "anthropic");
});
