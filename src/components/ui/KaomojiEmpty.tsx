import { useEffect, useState, type ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

type KaomojiEmptyProps = {
	/** Which empty place this is. Each place remembers the face it showed last. */
	kind: string;
	faces: ReadonlyArray<string>;
	/** One plain sentence that says what is empty. */
	line: string;
	hint?: string;
	/** At most one button or link. */
	action?: ReactNode;
	className?: string;
};

const lastFaces = new Map<string, string>();

/** A random face that is not the one shown last time. */
function pickFace(faces: ReadonlyArray<string>, last: string | undefined): string {
	const fresh = faces.filter((face) => face !== last);
	return fresh[Math.floor(Math.random() * fresh.length)] ?? faces[0] ?? "";
}

/**
 * Empty state with a kaomoji (F117): a face, one line, one hint and at most one action. The face is new on every visit.
 *
 * Trap: the face is picked on mount. Give it a `key` when the same spot can show another empty place, like a tab.
 * Trap: not a loading state. Show it only once the list is known to be empty.
 *
 * @example
 * ```tsx
 * <KaomojiEmpty key={tab} kind={`downloads-${tab}`} faces={["(・・ )?", "(T_T)"]} line="Nothing finished yet." hint="Episodes land here." />
 * ```
 */
export default function KaomojiEmpty({ kind, faces, line, hint, action, className }: KaomojiEmptyProps): ReactNode {
	// State
	const [face] = useState<string>(() => pickFace(faces, lastFaces.get(kind)));

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	useEffect(() => {
		lastFaces.set(kind, face);
	}, [kind, face]);

	return (
		<m.div
			data-empty={kind}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.28, ease: "easeOut" }}
			initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
			className={cn("flex flex-col items-center gap-5 px-6 py-14 text-center", className)}
		>
			<m.span
				data-kaomoji
				aria-hidden="true"
				animate={{ scale: 1 }}
				initial={reduce ? false : { scale: 0.9 }}
				transition={{ type: "spring", stiffness: 320, damping: 18 }}
				className="font-mono text-[34px] leading-none whitespace-nowrap text-muted-foreground select-none"
			>
				{face}
			</m.span>
			<div role="status" className="flex flex-col items-center gap-1.5">
				<p data-empty-line className="text-[15px] font-medium text-foreground">
					{line}
				</p>
				{hint && <p className="max-w-[44ch] text-[13.5px] text-pretty text-muted-foreground">{hint}</p>}
				{action && <div className="mt-3">{action}</div>}
			</div>
		</m.div>
	);
}
