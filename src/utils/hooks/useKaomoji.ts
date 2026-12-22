import { useEffect, useState } from "react";

const lastFaces = new Map<string, string>();

/** A random face that is not the one shown last time. */
function pickFace(faces: ReadonlyArray<string>, last: string | undefined): string {
	const fresh = faces.filter((face) => face !== last);
	return fresh[Math.floor(Math.random() * fresh.length)] ?? faces[0] ?? "";
}

/**
 * The face for an empty place (F117): picked on mount, never the one this `kind` showed last, so each visit gets a new one.
 *
 * Trap: picked once. Give the owner a `key` when the same spot can show another empty place.
 *
 * @example
 * ```tsx
 * const face = useKaomoji("search-nothing", ["(・・ )?", "(T_T)"]);
 * ```
 */
export default function useKaomoji(kind: string, faces: ReadonlyArray<string>): string {
	// State
	const [face] = useState<string>(() => pickFace(faces, lastFaces.get(kind)));

	// Effects
	useEffect(() => {
		lastFaces.set(kind, face);
	}, [kind, face]);

	return face;
}
