export function extractJson(text: string): unknown {
	const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
	const body = (fenced ? fenced[1] : text).trim();
	const start = body.search(/[[{]/);
	if (start < 0) throw new Error("no JSON found in reply");
	const open = body[start];
	const close = open === "{" ? "}" : "]";
	const end = body.lastIndexOf(close);
	if (end < start) throw new Error("unterminated JSON in reply");
	return JSON.parse(body.slice(start, end + 1));
}
