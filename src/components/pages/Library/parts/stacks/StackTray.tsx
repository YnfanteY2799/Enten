import { ArrowRightIcon, CaretUpIcon } from "@phosphor-icons/react";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";
import KeepApart from "./KeepApart.tsx";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { Stack } from "../../utils/stacks.ts";

type StackTrayProps = {
	stack: Stack;
	edits: LibraryEdits;
	onClose: () => void;
	/** The parts, as cards. */
	children: ReactNode;
};

const OPENS = { type: "spring", stiffness: 260, damping: 32 } as const;
const PILL = `${FOCUS_RING} inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors hover:bg-foreground/8`;

/**
 * A story that is open on the shelf (D-88): its parts in order, under the row its card is in. The cards after it close up to that row.
 *
 * Escape closes it, and the focus goes back to the card.
 *
 * Trap: it only clips while it opens and closes. Quick edit of a card stands out of it.
 *
 * @example
 * ```tsx
 * <StackTray stack={stack} edits={edits} onClose={close}><ul>…</ul></StackTray>
 * ```
 */
export default function StackTray({ stack, edits, onClose, children }: StackTrayProps): ReactNode {
	const { title, parts } = stack;

	// Refs
	const ref = useRef<HTMLLIElement>(null);

	// Hooks
	const t = useT();
	const titleId = useId();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const [first] = parts;

	// Functions
	function close(): void {
		const tray = ref.current;
		const inside = tray?.contains(document.activeElement);
		onClose();
		// A story can be on more than one shelf, and its card is always the one before.
		if (inside) tray?.previousElementSibling?.querySelector<HTMLElement>("[data-shelf-link]")?.focus();
	}

	function onKeyDown(event: KeyboardEvent): void {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.stopPropagation();
		close();
	}

	// Effects
	// Opened near the foot of the window, it would be out of sight.
	useEffect(() => {
		const timer = window.setTimeout(
			() => {
				const tray = ref.current;
				// Shelves by genre open it on each of them: only go to the one that was pressed, or to the first.
				const pressed = tray?.previousElementSibling?.contains(document.activeElement);
				if (pressed || document.querySelector("[data-stack-tray]") === tray) tray?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
			},
			reduce ? 0 : 320,
		);
		return (): void => window.clearTimeout(timer);
	}, [reduce]);

	return (
		<m.li
			ref={ref}
			data-stack-tray
			onKeyDown={onKeyDown}
			className="col-span-full w-full scroll-mt-32 scroll-mb-6"
			// The height is meant, as in `FoldBox`: the rows below make room, and the covers inside keep their shape.
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			initial={{ height: 0, opacity: 0, overflow: "clip" }}
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			exit={{ height: 0, opacity: 0, overflow: "clip" }}
			transition={reduce ? { duration: 0 } : OPENS}
			// react-doctor-disable-next-line react-doctor/no-layout-property-animation
			animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
		>
			<section aria-labelledby={titleId} className="rounded-[22px] border border-border/70 bg-card/60 px-5 pt-4 pb-6">
				<div className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1">
					<h3 id={titleId} className="mr-auto min-w-0 font-heading text-[19px] leading-tight font-bold">
						{title}{" "}
						<span className="font-sans text-[13px] font-medium text-muted-foreground tabular-nums">{t("library.stack.parts", { count: parts.length })}</span>
					</h3>
					{first && (
						<Link to={`${shelfPath(first)}?story=1`} className={PILL}>
							{t("series.story.title", { mode: first.mode })}
							<ArrowRightIcon aria-hidden weight="bold" className="size-3.5" />
						</Link>
					)}
					<KeepApart parts={parts} edits={edits} className={PILL} />
					<button type="button" onClick={close} className={cn(PILL, "bg-foreground/6")}>
						<CaretUpIcon aria-hidden weight="bold" className="size-3.5" />
						{t("library.stack.close")}
					</button>
				</div>
				{children}
			</section>
		</m.li>
	);
}
