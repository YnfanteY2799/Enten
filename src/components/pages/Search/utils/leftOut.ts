/** What can be left out although it is only a number. */
const HEIGHT = /^(?:480|720|1080|2160)p?$/;

/** `-720p`, `-dub`, `-"multi sub"`, at the start or after a space. */
const LEFT_OUT = /(^|\s)-(?:"([^"]+)"|([\p{L}\p{N}][^\s"]*))(?=\s|$)/gu;

/** How many things one search leaves out at most. */
export const MOST_LEFT_OUT = 12;

/** One thing to leave out as the chips have it: without spaces around it, in small letters. */
export function leftOutWord(text: string): string {
	return text.trim().replace(/^-+/, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * The words of a search without what it leaves out, and what that is.
 *
 * Trap: some titles have a part between two dashes ("Re:ZERO -Starting Life in Another World-"). With a word that ends in a dash behind it, a
 * dash is no "not".
 *
 * @example
 * ```ts
 * splitLeftOut('frieren -720p -"multi sub"'); // { words: "frieren", leftOut: ["720p", "multi sub"] }
 * splitLeftOut("frieren - 05"); // { words: "frieren - 05", leftOut: [] }
 * ```
 */
export function splitLeftOut(text: string): { words: string; leftOut: Array<string> } {
	const leftOut: Array<string> = [];
	const words = text.replace(LEFT_OUT, (whole: string, before: string, quoted: string | undefined, word: string | undefined, at: number) => {
		const closes = /\S-(?=\s|$)/u.test(text.slice(at + before.length + 1));
		const isNumber = word !== undefined && /^\d+(?:\.\d+)?(?:v\d)?$/.test(word) && !HEIGHT.test(word);
		if (closes || isNumber) return whole;
		leftOut.push(leftOutWord(quoted ?? word ?? ""));
		return before;
	});
	return leftOut.length === 0 ? { words: text, leftOut } : { words: words.replace(/\s+/g, " ").trim(), leftOut: leftOut.filter(Boolean) };
}

/** Both lists in one, each thing once. */
export function mergeLeftOut(known: ReadonlyArray<string> | null | undefined, more: ReadonlyArray<string>): Array<string> {
	return [...new Set([...(known ?? []), ...more.map(leftOutWord)])].filter(Boolean).slice(0, MOST_LEFT_OUT);
}
