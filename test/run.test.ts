import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../src/cli.ts";
import { renderReport } from "../src/render.ts";
import { runTree } from "../src/run.ts";
import { DEFAULT_SCORING } from "../src/scoring.ts";
import { autoReply, scriptedProvider } from "./helpers.ts";

function opts(maxCalls: number, maxOutputTokens = 1_000_000) {
	const gen = scriptedProvider("gen", autoReply);
	const crit = scriptedProvider("crit", autoReply);
	return {
		gen,
		crit,
		options: {
			problem: "design a retry strategy",
			generator: gen.provider,
			critic: crit.provider,
			frames: 6,
			seed: 3,
			scoring: DEFAULT_SCORING,
			maxCalls,
			maxOutputTokens,
			perCallTokens: 500,
			id: "test-run",
		},
	};
}

test("full run produces three deepened picks and a report", async () => {
	const { options } = opts(100);
	const r = await runTree(options);
	assert.equal(r.partial, false);
	assert.equal(r.picks.length, 3);
	assert.equal(r.deepened.length, 3);
	assert.equal(r.frames.length, 6);
	assert.ok(r.calls.every((c) => c.usage.outputTokens === 50));
	const md = renderReport(r);
	for (const h of ["## Top picks", "## Shortlist", "## Traps", "## Frame coverage", "**First step:**"]) {
		assert.ok(md.includes(h), h);
	}
});

test("budget cap never exceeded", async () => {
	for (const cap of [1, 3, 7, 9, 12]) {
		const { options, gen, crit } = opts(cap);
		const r = await runTree({ ...options, concurrency: 3 });
		const sent = gen.requests.length + crit.requests.length;
		assert.ok(sent <= cap, `cap ${cap} but sent ${sent}`);
		assert.equal(r.calls.length, sent);
		assert.equal(r.partial, true);
		assert.match(renderReport(r), /Partial result/);
	}
	const t = opts(100, 300);
	const r = await runTree(t.options);
	assert.ok(r.calls.reduce((n, c) => n + c.usage.outputTokens, 0) <= 300);
	assert.equal(r.partial, true);
	for (const req of [...t.gen.requests, ...t.crit.requests]) assert.ok(req.maxTokens <= 300);
});

function io(fetchImpl?: typeof fetch) {
	const out: string[] = [];
	const err: string[] = [];
	return {
		out,
		err,
		io: { env: {}, stdout: (s: string) => out.push(s), stderr: (s: string) => err.push(s), fetchImpl },
	};
}

test("dry run sends no requests", async () => {
	let sent = 0;
	const fetchImpl = (async () => {
		sent++;
		throw new Error("network used");
	}) as unknown as typeof fetch;
	const t = io(fetchImpl);
	const code = await main(["design a retry strategy", "--model", "m", "--dry-run", "--json"], t.io);
	assert.equal(code, 0);
	assert.equal(sent, 0);
	const plan = JSON.parse(t.out[0]);
	assert.equal(plan.dryRun, true);
	assert.equal(plan.frames.length, 6);
	assert.equal(plan.plan.total, 14);
});

test("cli exit codes", async () => {
	assert.equal(await main(["--frames", "zero", "p"], io().io), 2);
	assert.equal(await main(["p"], io().io), 2);
	assert.equal(await main(["--bogus"], io().io), 2);
	const failing = (async () => new Response("nope", { status: 401 })) as unknown as typeof fetch;
	const dir = mkdtempSync(join(tmpdir(), "tot-"));
	assert.equal(await main(["p", "--model", "m", "--out", dir], io(failing).io), 1);
});

test("cli writes run json and report", async () => {
	const fetchImpl = (async (_url: string, init: RequestInit) => {
		const body = JSON.parse(String(init.body));
		const text = autoReply({
			system: body.messages[0].content,
			prompt: body.messages[1].content,
			maxTokens: body.max_tokens,
		});
		return new Response(
			JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 5, completion_tokens: 20 } }),
		);
	}) as unknown as typeof fetch;
	const dir = mkdtempSync(join(tmpdir(), "tot-"));
	const t = io(fetchImpl);
	const code = await main(
		["p", "--model", "m", "--base-url", "http://localhost:1/v1", "--out", dir, "--frames", "3"],
		t.io,
	);
	assert.equal(code, 0);
	const files = readdirSync(dir).sort();
	assert.equal(files.length, 2);
	const run = JSON.parse(readFileSync(join(dir, files[0]), "utf8"));
	assert.equal(run.picks.length, 3);
	assert.ok(run.calls.length > 0);
	assert.ok(run.calls[0].request.messages);
});
