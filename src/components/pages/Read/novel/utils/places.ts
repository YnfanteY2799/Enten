import type { NovelBlock, NovelBook, NovelChapter, NovelSpot } from "@/api/Reader/index.ts";

/** What is on the screen of a novel. */
export type NovelPlace = {
	/** The paragraph at the top. */
	spot: NovelSpot;
	/** The last one of which something is seen. */
	last: NovelSpot;
	/** The end of the last chapter is seen. */
	seen: boolean;
};

/** Where to go: a paragraph, or so many letters into a file of the book. */
export type NovelGoal = NovelSpot | { part: number; letters: number };

export function isBefore(a: NovelSpot, b: NovelSpot): boolean {
	return a.part < b.part || (a.part === b.part && a.block < b.block);
}

export function isSame(a: NovelSpot, b: NovelSpot): boolean {
	return a.part === b.part && a.block === b.block;
}

/** What a paragraph is called where only one word fits. */
export function spotKey({ part, block }: NovelSpot): string {
	return `${String(part)}.${String(block)}`;
}

/** How many letters come before each file of the book. */
export function startsOf(parts: NovelBook["parts"]): ReadonlyArray<number> {
	let before = 0;
	return parts.map(({ letters }) => {
		const start = before;
		before += letters;
		return start;
	});
}

/** How many letters come before a paragraph. `blocks`: of its file, when they are here. */
export function lettersAt(starts: ReadonlyArray<number>, { part, block }: NovelSpot, blocks: ReadonlyArray<NovelBlock> | undefined): number {
	return (starts[part] ?? 0) + (blocks ?? []).slice(0, block).reduce((sum, { letters }) => sum + letters, 0);
}

/** The file of the book that has this letter, and how far into it. */
export function goalAt(starts: ReadonlyArray<number>, letters: number): NovelGoal {
	let part = 0;
	starts.forEach((start, at) => {
		if (start <= letters) part = at;
	});
	return { part, letters: letters - (starts[part] ?? 0) };
}

/** Which paragraph of a file that is. */
export function blockOf(goal: NovelGoal, blocks: ReadonlyArray<NovelBlock>): number {
	if ("block" in goal) return Math.min(goal.block, Math.max(0, blocks.length - 1));
	let before = 0;
	const at = blocks.findIndex(({ letters }) => {
		before += letters;
		return before > goal.letters;
	});
	return at === -1 ? Math.max(0, blocks.length - 1) : at;
}

/** The chapter a place is in. -1: before the first one. */
export function chapterAt(contents: ReadonlyArray<NovelChapter>, spot: NovelSpot): number {
	return lastIndexOf(contents, (chapter) => !isBefore(spot, chapter));
}

/** The last one for which it is so, or -1. */
export function lastIndexOf<T>(list: ReadonlyArray<T>, isSo: (one: T) => boolean): number {
	let at = list.length - 1;
	while (at >= 0 && !isSo(list[at] as T)) at -= 1;
	return at;
}
