import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { planCalls } from "./budget.ts";
import { selectFrames } from "./frames.ts";
import { apiKeyFor, createProvider, detectKind, ProviderError } from "./providers.ts";
import { renderReport } from "./render.ts";
import { type RunResult, runTree } from "./run.ts";
import { DEFAULT_SCORING, type ScoringConfig, validateScoring } from "./scoring.ts";

export const EXIT = { ok: 0, provider: 1, config: 2, budget: 3 } as const;

const HELP = `tot - tree-of-thought ideation on any LLM, with no tool access

Usage: tot "<problem>" --model <id> [options]

  --model <id>              generator model (required unless --dry-run)
  --critic-model <id>       critic model (default: same as --model)
  --provider <kind>         anthropic | openai (default: guessed from model/base URL)
  --base-url <url>          OpenAI-compatible or Anthropic base URL (e.g. http://localhost:11434/v1)
  --critic-provider <kind>  provider for the critic
  --critic-base-url <url>   base URL for the critic
  --frames <n>              number of frames, 1-8 (default 6)
  --seed <n>                seed for frame selection (default 1)
  --scoring <file>          scoring.json with weights and trap rules
  --max-calls <n>           hard cap on model calls (default 30)
  --max-output-tokens <n>   hard cap on output tokens for the whole run (default 30000)
  --call-tokens <n>         max output tokens per call (default 1200)
  --out <dir>               where runs are written (default ./runs)
  --json                    print the run JSON instead of the report
  --dry-run                 print the call plan and exit; sends nothing
  -h, --help                show this help

Keys: TOT_API_KEY, or ANTHROPIC_API_KEY / OPENAI_API_KEY. Local servers need no key.
Exit codes: 0 report written, 1 provider error, 2 bad flags or config, 3 budget hit (partial report written).`;

class ConfigError extends Error {}

function int(v: string | undefined, name: string, def: number, min = 1): number {
	if (v === undefined) return def;
	const n = Number(v);
	if (!Number.isInteger(n) || n < min) throw new ConfigError(`--${name} must be an integer >= ${min}`);
	return n;
}

export interface CliIO {
	env: Record<string, string | undefined>;
	stdout: (s: string) => void;
	stderr: (s: string) => void;
	fetchImpl?: typeof fetch;
	cwd?: string;
}

export async function main(argv: string[], io: CliIO): Promise<number> {
	let parsed: ReturnType<typeof parse>;
	try {
		parsed = parse(argv);
	} catch (err) {
		io.stderr(`${err instanceof Error ? err.message : String(err)}\nRun tot --help for usage.`);
		return EXIT.config;
	}
	const { values, positionals } = parsed;
	if (values.help) {
		io.stdout(HELP);
		return EXIT.ok;
	}
	let cfg: {
		frames: number;
		seed: number;
		maxCalls: number;
		maxOutputTokens: number;
		callTokens: number;
		scoring: ScoringConfig;
	};
	try {
		cfg = {
			frames: Math.min(8, int(values.frames, "frames", 6)),
			seed: int(values.seed, "seed", 1, 0),
			maxCalls: int(values["max-calls"], "max-calls", 30),
			maxOutputTokens: int(values["max-output-tokens"], "max-output-tokens", 30000, 64),
			callTokens: int(values["call-tokens"], "call-tokens", 1200, 64),
			scoring: values.scoring ? validateScoring(JSON.parse(readFileSync(values.scoring, "utf8"))) : DEFAULT_SCORING,
		};
	} catch (err) {
		io.stderr(err instanceof Error ? err.message : String(err));
		return EXIT.config;
	}
	const problem = positionals.join(" ").trim();
	if (!problem) {
		io.stderr('Give a problem, e.g. tot "design a retry strategy" --model <id>');
		return EXIT.config;
	}
	if (values["dry-run"]) {
		const frames = selectFrames(cfg.frames, cfg.seed).map((f) => f.id);
		const plan = planCalls(frames.length, 4, cfg.callTokens);
		const out = {
			dryRun: true,
			problem,
			model: values.model ?? null,
			criticModel: values["critic-model"] ?? values.model ?? null,
			frames,
			plan,
			caps: { maxCalls: cfg.maxCalls, maxOutputTokens: cfg.maxOutputTokens },
			fitsBudget: plan.total <= cfg.maxCalls && plan.worstCaseOutputTokens <= cfg.maxOutputTokens,
		};
		io.stdout(
			values.json
				? JSON.stringify(out, null, 2)
				: [
						`Dry run: no requests sent.`,
						`Frames (${frames.length}): ${frames.join(", ")}`,
						`Planned calls: ${plan.diverge} diverge + ${plan.critic} critic + ${plan.final} final + ${plan.deepen} deepen = ${plan.total} (plus up to one repair per failed reply)`,
						`Worst-case output tokens: ${plan.total} x ${cfg.callTokens} = ${plan.worstCaseOutputTokens}`,
						`Caps: ${cfg.maxCalls} calls, ${cfg.maxOutputTokens} output tokens${out.fitsBudget ? "" : " (the run may stop early and write a partial report)"}`,
					].join("\n"),
		);
		return EXIT.ok;
	}
	if (!values.model) {
		io.stderr("--model is required (or use --dry-run)");
		return EXIT.config;
	}
	const genKind = detectKind(values.model, values["base-url"], values.provider);
	const criticModel = values["critic-model"] ?? values.model;
	const criticBase = values["critic-base-url"] ?? (values["critic-model"] ? undefined : values["base-url"]);
	const criticKind = detectKind(criticModel, criticBase, values["critic-provider"] ?? undefined);
	const generator = createProvider({
		kind: genKind,
		model: values.model,
		baseUrl: values["base-url"],
		apiKey: apiKeyFor(genKind, io.env),
		fetchImpl: io.fetchImpl,
	});
	const critic = createProvider({
		kind: criticKind,
		model: criticModel,
		baseUrl: criticBase,
		apiKey: apiKeyFor(criticKind, io.env),
		fetchImpl: io.fetchImpl,
		temperature: 0,
	});
	let result: RunResult;
	try {
		result = await runTree({
			problem,
			generator,
			critic,
			frames: cfg.frames,
			seed: cfg.seed,
			scoring: cfg.scoring,
			maxCalls: cfg.maxCalls,
			maxOutputTokens: cfg.maxOutputTokens,
			perCallTokens: cfg.callTokens,
		});
	} catch (err) {
		if (err instanceof ProviderError) {
			io.stderr(err.message);
			return EXIT.provider;
		}
		throw err;
	}
	const dir = resolve(io.cwd ?? process.cwd(), values.out ?? "runs");
	mkdirSync(dir, { recursive: true });
	const report = renderReport(result);
	writeFileSync(join(dir, `${result.id}.json`), `${JSON.stringify(result, null, 2)}\n`);
	writeFileSync(join(dir, `${result.id}.md`), report);
	io.stdout(values.json ? JSON.stringify(result, null, 2) : report);
	io.stderr(`Wrote ${join(dir, `${result.id}.json`)} and ${result.id}.md`);
	return result.partial ? EXIT.budget : EXIT.ok;
}

function parse(argv: string[]) {
	return parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			model: { type: "string" },
			"critic-model": { type: "string" },
			provider: { type: "string" },
			"base-url": { type: "string" },
			"critic-provider": { type: "string" },
			"critic-base-url": { type: "string" },
			frames: { type: "string" },
			seed: { type: "string" },
			scoring: { type: "string" },
			"max-calls": { type: "string" },
			"max-output-tokens": { type: "string" },
			"call-tokens": { type: "string" },
			out: { type: "string" },
			json: { type: "boolean" },
			"dry-run": { type: "boolean" },
			help: { type: "boolean", short: "h" },
		},
	});
}
