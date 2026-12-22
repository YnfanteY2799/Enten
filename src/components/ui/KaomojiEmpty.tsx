import type { ReactNode } from "react";
import useKaomoji from "@/utils/hooks/useKaomoji.ts";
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
	/** A small card's version: left-aligned, with less room around it. */
	compact?: boolean;
	className?: string;
};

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
export default function KaomojiEmpty({ kind, faces, line, hint, action, compact, className }: KaomojiEmptyProps): ReactNode {
	// Hooks
	const face = useKaomoji(kind, faces);
	const reduce = Boolean(useReducedMotion());

	return (
		<m.div
			data-empty={kind}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.28, ease: "easeOut" }}
			initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
			className={cn(compact ? "flex flex-col items-start gap-3 pt-3 text-left" : "flex flex-col items-center gap-5 px-6 py-14 text-center", className)}
		>
			<m.span
				data-kaomoji
				aria-hidden="true"
				animate={{ scale: 1 }}
				initial={reduce ? false : { scale: 0.9 }}
				transition={{ type: "spring", stiffness: 320, damping: 18 }}
				className={cn("font-mono leading-none whitespace-nowrap text-muted-foreground select-none", compact ? "text-[28px]" : "text-[34px]")}
			>
				{face}
			</m.span>
			<div role="status" className={cn("flex flex-col gap-1.5", compact ? "items-start" : "items-center")}>
				<p data-empty-line className="text-[15px] font-medium text-foreground">
					{line}
				</p>
				{hint && <p className="max-w-[44ch] text-[13.5px] text-pretty text-muted-foreground">{hint}</p>}
				{action && <div className={compact ? "mt-1.5" : "mt-3"}>{action}</div>}
			</div>
		</m.div>
	);
}
