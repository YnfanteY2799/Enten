import { drawnProgress, shelfName, spineColors } from "./shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { CSSProperties } from "react";

/** Its length nobody knows: thick, but not the thickest. */
const UNKNOWN_LENGTH = 700;

/** How thick and how tall the back of its book is, by its length. */
function backOf({ seriesId, totalUnits }: LibraryItem): { thick: number; tall: number } {
	return { thick: Math.round(34 + Math.min(40, Math.sqrt(totalUnits ?? UNKNOWN_LENGTH) * 1.9)), tall: 232 + ((seriesId * 29) % 5) * 11 };
}

/** The room a *Spine* takes, for one that is not drawn yet: with a wrong guess the whole shelf is laid out again for each that comes in sight. */
export function spineRoom(item: LibraryItem): CSSProperties {
	const { thick, tall } = backOf(item);
	return { width: `calc(${thick}px * var(--k, 1))`, containIntrinsicHeight: `calc(${tall}px * var(--k, 1) + 9px)` };
}

/** What the drawings of a card are measured by (`library.css`): progress, colours, and how thick and tall its book is. */
export function faceStyle(item: LibraryItem): CSSProperties {
	const { thick, tall } = backOf(item);
	const root = Math.sqrt(item.totalUnits ?? UNKNOWN_LENGTH);
	return {
		"--p": drawnProgress(item),
		"--deep": spineColors(item).top,
		"--sw": thick,
		"--sh": tall,
		"--th": `${Math.round(16 + Math.min(34, root * 2))}px`,
	} as CSSProperties;
}

export function isLatin(text: string): boolean {
	return /^[\x20-\x7e]*$/.test(text);
}

/** The name as a poster has it: without what every film has in front, up to its first pause. A user's own title is left alone. */
export function posterName(item: LibraryItem): string {
	if (item.titleUser !== null) return item.titleUser;
	const whole = shelfName(item)
		.replace(/^(劇場版|新劇場版)\s*/, "")
		.replace(/[-〈(].*$/, "")
		.trim();
	const [first = ""] = whole.split(/[\s　:：]/);
	if (whole === "") return shelfName(item);
	return isLatin(whole) || (first.length < 3 && whole.length < 16) ? whole : first;
}

/** How long a name is written from top to bottom, in letters of its size. Latin letters lie on their side there, and are not as long. */
export function lengthOf(name: string): number {
	return [...name].reduce((sum, letter) => sum + (/[A-Z&@%]/.test(letter) ? 0.76 : /[a-z0-9]/.test(letter) ? 0.55 : /[\s!-/:-?]/.test(letter) ? 0.4 : 1.02), 0);
}
