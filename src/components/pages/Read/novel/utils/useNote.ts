import { readerPart, type NovelBlock, type NovelSpot } from "@/api/Reader/index.ts";
import { useCallback, useState, type RefObject } from "react";

import type { NoteAt } from "../parts/NoteCard.tsx";
import type { NovelTexts } from "./useTexts.ts";

type NoteProps = {
	session: string;
	texts: NovelTexts;
	/** What the card is placed in. */
	root: RefObject<HTMLElement | null>;
};

type Note = {
	/** `blocks` is `null` while its text is on the way. */
	note: { at: NoteAt; blocks: ReadonlyArray<NovelBlock> | null } | null;
	/** `element`: the mark in the text that was pressed. */
	openNote: (from: NovelSpot & { count: number }, element: HTMLElement) => Promise<void>;
	closeNote: () => void;
};

/**
 * The note of a novel that is open over its text.
 *
 * @example
 * ```ts
 * const { note, openNote, closeNote } = useNote({ session: session.session, texts, root });
 * ```
 */
export default function useNote({ session, texts, root }: NoteProps): Note {
	// State
	const [note, setNote] = useState<Note["note"]>(null);

	// Memoized Functions
	const closeNote = useCallback((): void => setNote(null), []);

	// Functions
	async function openNote(from: NovelSpot & { count: number }, element: HTMLElement): Promise<void> {
		const box = element.getClientRects()[0];
		const around = root.current?.getBoundingClientRect();
		if (!box || !around) return;
		const where = { left: (box.left + box.right) / 2 - around.left, top: box.top - around.top, bottom: box.bottom - around.top };
		setNote({ at: where, blocks: null });
		const near = texts.have.get(from.part);
		const blocks = near === undefined || near === "broken" ? await readerPart(session, from.part).catch(() => null) : near;
		const found = blocks?.slice(from.block, from.block + from.count) ?? [];
		// Another one was opened meanwhile, or this one was closed.
		setNote((prev) => (prev?.at === where ? { at: where, blocks: found } : prev));
	}

	return { note, openNote, closeNote };
}
