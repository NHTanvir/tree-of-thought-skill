export type ProviderKind = "anthropic" | "openai";

export interface Usage {
	inputTokens: number;
	outputTokens: number;
}

export interface CompletionRequest {
	system: string;
	prompt: string;
	maxTokens: number;
}

export interface CompletionResult {
	text: string;
	usage: Usage;
	request: unknown;
	response: unknown;
}

export interface Provider {
	kind: ProviderKind;
	model: string;
	complete(req: CompletionRequest): Promise<CompletionResult>;
}

export interface ProviderOptions {
	kind: ProviderKind;
	model: string;
	apiKey?: string;
	baseUrl?: string;
	fetchImpl?: typeof fetch;
	maxRetries?: number;
	sleep?: (ms: number) => Promise<void>;
	temperature?: number;
}

export class ProviderError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.name = "ProviderError";
		this.status = status;
	}
}

const DEFAULT_BASE: Record<ProviderKind, string> = {
	anthropic: "https://api.anthropic.com/v1",
	openai: "https://api.openai.com/v1",
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function buildRequest(
	opts: ProviderOptions,
	req: CompletionRequest,
): { url: string; headers: Record<string, string>; body: Record<string, unknown> } {
	const base = (opts.baseUrl ?? DEFAULT_BASE[opts.kind]).replace(/\/+$/, "");
	const temperature = opts.temperature ?? 1;
	if (opts.kind === "anthropic") {
		const headers: Record<string, string> = {
			"content-type": "application/json",
			"anthropic-version": "2023-06-01",
		};
		if (opts.apiKey) headers["x-api-key"] = opts.apiKey;
		return {
			url: `${base}/messages`,
			headers,
			body: {
				model: opts.model,
				max_tokens: req.maxTokens,
				temperature,
				system: req.system,
				messages: [{ role: "user", content: req.prompt }],
			},
		};
	}
	const headers: Record<string, string> = { "content-type": "application/json" };
	if (opts.apiKey) headers.authorization = `Bearer ${opts.apiKey}`;
	return {
		url: `${base}/chat/completions`,
		headers,
		body: {
			model: opts.model,
			max_tokens: req.maxTokens,
			temperature,
			messages: [
				{ role: "system", content: req.system },
				{ role: "user", content: req.prompt },
			],
		},
	};
}

function readResponse(kind: ProviderKind, json: any): { text: string; usage: Usage } {
	if (kind === "anthropic") {
		const text = Array.isArray(json?.content)
			? json.content
					.filter((b: any) => b?.type === "text")
					.map((b: any) => b.text)
					.join("")
			: "";
		return {
			text,
			usage: {
				inputTokens: json?.usage?.input_tokens ?? 0,
				outputTokens: json?.usage?.output_tokens ?? 0,
			},
		};
	}
	return {
		text: json?.choices?.[0]?.message?.content ?? "",
		usage: {
			inputTokens: json?.usage?.prompt_tokens ?? 0,
			outputTokens: json?.usage?.completion_tokens ?? 0,
		},
	};
}

function isRetryable(status: number): boolean {
	return status === 429 || status >= 500;
}

export function createProvider(opts: ProviderOptions): Provider {
	const fetchImpl = opts.fetchImpl ?? fetch;
	const sleep = opts.sleep ?? defaultSleep;
	const maxRetries = opts.maxRetries ?? 3;
	return {
		kind: opts.kind,
		model: opts.model,
		async complete(req) {
			const { url, headers, body } = buildRequest(opts, req);
			let attempt = 0;
			for (;;) {
				let status = 0;
				let message = "";
				try {
					const res = await fetchImpl(url, { method: "POST", headers, body: JSON.stringify(body) });
					status = res.status;
					if (res.ok) {
						const json = await res.json();
						const { text, usage } = readResponse(opts.kind, json);
						return { text, usage, request: body, response: json };
					}
					message = (await res.text()).slice(0, 500);
				} catch (err) {
					message = err instanceof Error ? err.message : String(err);
				}
				const retryable = status === 0 || isRetryable(status);
				if (!retryable || attempt >= maxRetries) {
					throw new ProviderError(`${opts.kind} request failed (status ${status}): ${message}`, status);
				}
				await sleep(Math.min(8000, 500 * 2 ** attempt));
				attempt++;
			}
		},
	};
}

export function detectKind(model: string, baseUrl: string | undefined, explicit?: string): ProviderKind {
	if (explicit === "anthropic" || explicit === "openai") return explicit;
	if (baseUrl) return baseUrl.includes("anthropic.com") ? "anthropic" : "openai";
	return model.startsWith("claude") ? "anthropic" : "openai";
}

export function apiKeyFor(kind: ProviderKind, env: Record<string, string | undefined>): string | undefined {
	if (env.TOT_API_KEY) return env.TOT_API_KEY;
	return kind === "anthropic" ? env.ANTHROPIC_API_KEY : env.OPENAI_API_KEY;
}
