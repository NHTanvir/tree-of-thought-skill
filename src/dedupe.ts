import type { Idea } from "./diverge.ts";

const STOP = new Set(
	"a an and are as at be by for from has in is it its of on or that the this to with use using via into we you".split(
		" ",
	),
);

export function tokens(text: string): Set<string> {
	return new Set(
		text
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.filter((t) => t.length > 1 && !STOP.has(t)),
	);
}

export function jaccard(a: Set<string>, b: Set<string>): number {
	if (a.size === 0 && b.size === 0) return 1;
	let inter = 0;
	for (const t of a) if (b.has(t)) inter++;
	return inter / (a.size + b.size - inter);
}

export interface DedupeResult {
	kept: Idea[];
	merged: { keptId: string; droppedId: string; similarity: number }[];
}

export function dedupe(ideas: Idea[], threshold = 0.5): DedupeResult {
	const kept: Idea[] = [];
	const keptTokens: Set<string>[] = [];
	const merged: DedupeResult["merged"] = [];
	for (const idea of ideas) {
		const t = tokens(`${idea.title} ${idea.idea}`);
		let match = -1;
		let best = 0;
		for (let i = 0; i < kept.length; i++) {
			const s = jaccard(t, keptTokens[i]);
			if (s >= threshold && s > best) {
				best = s;
				match = i;
			}
		}
		if (match >= 0) {
			merged.push({ keptId: kept[match].id, droppedId: idea.id, similarity: Math.round(best * 100) / 100 });
		} else {
			kept.push(idea);
			keptTokens.push(t);
		}
	}
	return { kept, merged };
}
