import type { ReactNode } from "react";

/** As much of the note as a tooltip has room for. */
const GLANCE = 180;

/**
 * A slip of ruled paper tucked in at the top of a card: there is a note on this series. It comes out a little when you point at the card, and its
 * first lines show when you rest on it.
 *
 * Trap: decorative. The card tells screen readers that there is a note.
 *
 * @example
 * ```tsx
 * <NoteSlip note={item.note} />
 * ```
 */
export default function NoteSlip({ note }: { note: string | null }): ReactNode {
	if (note === null) return null;
	return <span aria-hidden data-note-slip title={note.length > GLANCE ? `${note.slice(0, GLANCE)}…` : note} className="lib-note" />;
}
