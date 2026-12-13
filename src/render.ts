import type { RunResult } from "./run.ts";

const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderReport(r: RunResult): string {
	const lines: string[] = [];
	lines.push(`# Tree-of-thought report`, "");
	lines.push(`**Problem:** ${r.problem}`, "");
	lines.push(
		`Run \`${r.id}\` · seed ${r.seed} · generator \`${r.generatorModel}\` · critic \`${r.criticModel}\` · ${r.calls.length} calls`,
		"",
	);
	if (r.partial) lines.push(`> **Partial result:** the budget was reached before the run finished.`, "");

	lines.push("## Top picks", "");
	if (r.picks.length === 0) lines.push("No idea survived the critic.", "");
	r.picks.forEach((p, i) => {
		const d = r.deepened.find((x) => x.id === p.id);
		lines.push(`### ${i + 1}. ${p.title}`, "", p.idea, "", `*Frame:* ${p.frame} · *Score:* ${p.total}`, "");
		if (d) {
			lines.push("**Plan**", "", ...d.plan.map((s, n) => `${n + 1}. ${s}`), "");
			lines.push("**Risks**", "", ...d.risks.map((s) => `- ${s}`), "");
			lines.push(`**First step:** ${d.firstStep}`, "");
		}
	});

	lines.push("## Shortlist", "");
	if (r.ranked.length > 0) {
		lines.push("| # | Idea | Frame | Feas. | Novel | Fit | Risk | Total |", "|---|---|---|---|---|---|---|---|");
		r.ranked.slice(0, 10).forEach((s, i) => {
			const c = s.scores;
			lines.push(
				`| ${i + 1} | ${esc(s.title)} | ${s.frame} | ${c.feasibility} | ${c.novelty} | ${c.fit} | ${c.risk} | ${s.total} |`,
			);
		});
		lines.push("");
	} else {
		lines.push("Nothing to list.", "");
	}

	lines.push("## Traps", "");
	if (r.traps.length === 0) lines.push("No traps flagged.", "");
	for (const t of r.traps) lines.push(`- **${t.title}** (${t.frame}, ${t.trap?.source}): ${t.trap?.reason}`);
	if (r.traps.length) lines.push("");

	lines.push("## Frame coverage", "");
	for (const f of r.frames) {
		const n = r.ideas.filter((i) => i.frame === f).length;
		const kept = r.ranked.filter((i) => i.frame === f).length;
		lines.push(`- ${f}: ${n} ideas, ${kept} on the shortlist`);
	}
	lines.push("");
	if (r.merged.length) lines.push(`Merged ${r.merged.length} near-duplicate ideas before scoring.`, "");
	if (r.notes.length) lines.push("## Notes", "", ...r.notes.map((n) => `- ${n}`), "");
	return lines.join("\n");
}
