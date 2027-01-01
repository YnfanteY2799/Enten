import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readerPart, type NovelBlock } from "@/api/Reader/index.ts";
import { ipcCode } from "@/utils/functions/helpers.ts";

export type NovelTexts = {
	/** The files of the book that are here. `broken`: it does not come. */
	have: ReadonlyMap<number, ReadonlyArray<NovelBlock> | "broken">;
	/** These have to be here. `keep`: these may stay, and all others go. */
	want: (parts: ReadonlyArray<number>, keep: ReadonlyArray<number>) => void;
};

type TextsProps = {
	session: string;
	/** While Enten is locked no text is in the window. */
	locked: boolean;
	/** Another book took its place, or the file is gone. */
	onGone: (code: string | null) => void;
};

/**
 * The text of a novel, one file of the book at a time: only what is on the screen and near it is here.
 *
 * @example
 * ```ts
 * const texts = useTexts({ session: session.session, locked, onGone: again });
 * texts.want([3, 4], [2, 3, 4, 5]);
 * ```
 */
export default function useTexts({ session, locked, onGone }: TextsProps): NovelTexts {
	// Refs
	const asked = useRef<Set<number>>(new Set());
	/** As it is now: a text that was asked for earlier may only fail after the file has changed. */
	const gone = useRef<TextsProps["onGone"]>(onGone);

	// State
	const [have, setHave] = useState<NovelTexts["have"]>(new Map());

	// Functions
	async function load(part: number): Promise<void> {
		let text: ReadonlyArray<NovelBlock> | "broken";
		try {
			text = await readerPart(session, part);
		} catch (cause) {
			const code = ipcCode(cause);
			if (code === "reader_closed" || code === "file_missing") {
				asked.current.delete(part);
				gone.current(code);
				return;
			}
			text = "broken";
		}
		// Nobody wants it any more.
		if (asked.current.has(part)) setHave((prev) => new Map(prev).set(part, text));
	}

	function want(parts: ReadonlyArray<number>, keep: ReadonlyArray<number>): void {
		if (locked) return;
		const near = new Set([...parts, ...keep]);
		const far = [...asked.current].filter((part) => !near.has(part));
		for (const part of far) asked.current.delete(part);
		if (far.length > 0) setHave((prev) => (far.some((part) => prev.has(part)) ? new Map([...prev].filter(([part]) => near.has(part))) : prev));
		for (const part of parts) {
			if (asked.current.has(part)) continue;
			asked.current.add(part);
			void load(part);
		}
	}

	// Effects
	useLayoutEffect(() => {
		gone.current = onGone;
	}, [onGone]);

	useEffect(() => {
		if (!locked) return;
		asked.current = new Set();
		setHave(new Map());
	}, [locked]);

	return { have, want };
}
