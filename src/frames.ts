export interface Frame {
	id: string;
	name: string;
	lens: string;
}

export const FRAMES: Frame[] = [
	{
		id: "inversion",
		name: "Inversion",
		lens: "Ask how to guarantee the worst outcome, then reverse each step into an idea.",
	},
	{
		id: "delete-it",
		name: "Delete it",
		lens: "Assume the cheapest answer is to remove the thing, the step or the requirement. What survives?",
	},
	{
		id: "10x-scale",
		name: "10x scale",
		lens: "Assume ten times the users, data or traffic. Only ideas that still hold at that size count.",
	},
	{
		id: "adversary",
		name: "Adversary",
		lens: "You are an attacker, a hostile reviewer or a careless user. Design ideas that survive you.",
	},
	{
		id: "analogy",
		name: "Analogy",
		lens: "Borrow a proven mechanism from an unrelated field and translate it to this problem.",
	},
	{
		id: "user-in-a-hurry",
		name: "User in a hurry",
		lens: "The person using this has ten seconds and no patience. What do they actually need?",
	},
	{
		id: "cost-first",
		name: "Cost first",
		lens: "Money, time and maintenance are the only metrics. Find the cheapest idea that works.",
	},
	{
		id: "time-travel",
		name: "Time travel",
		lens: "It is two years later and this choice is either praised or regretted. Work back from both.",
	},
];

export function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function selectFrames(count: number, seed: number, frames: Frame[] = FRAMES): Frame[] {
	const n = Math.max(1, Math.min(count, frames.length));
	const rand = mulberry32(seed);
	const pool = [...frames];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, n);
}
