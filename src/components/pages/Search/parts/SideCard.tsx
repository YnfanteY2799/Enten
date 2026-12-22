import { useId, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import Fold from "./Fold.tsx";

import type { Icon } from "@phosphor-icons/react";

type SideCardProps = {
	/** Names the card, and the key its folded state is kept under. */
	id: string;
	title: string;
	icon: Icon;
	/** A kanji beside the title, decorative. */
	mark?: string;
	/** Drawn behind the card's top, under everything else (a dithered wash). Decorative. */
	backdrop?: ReactNode;
	/** Drawn over the card's edge in place of its border (`DitherFrame`). Decorative. */
	frame?: ReactNode;
	/** Only a card that holds something folds: an empty one has nothing to put away, so its title is plain text. */
	collapsible: boolean;
	/** Beside the title, before the fold toggle (`CardAction`: Test all, Refresh). Hidden while folded. */
	action?: ReactNode;
	children: ReactNode;
};

const FOLDED_KEY = "enten.search.folded.";

function readFolded(id: string): boolean {
	try {
		return window.localStorage.getItem(FOLDED_KEY + id) === "1";
	} catch {
		return false;
	}
}

function writeFolded(id: string, folded: boolean): void {
	try {
		if (folded) window.localStorage.setItem(FOLDED_KEY + id, "1");
		else window.localStorage.removeItem(FOLDED_KEY + id);
	} catch {
		// A webview with storage turned off still folds, for this visit.
	}
}

/**
 * A card in the column beside Search (How your sources answer, Plan to Watch). When it holds something, its title folds the body away
 * and back; the choice is kept on this device, per card.
 *
 * The fold toggle is a caret at the end of the title row, where the eye ends the row. The title folds too on a click,
 * as the bigger target; the caret is the one control a keyboard or a screen reader meets, named after the card.
 * The action sits between the title and the caret, round and icon-only in the side column (`CardAction`): with its words there,
 * "Cómo responden tus fuentes" and *Probar todas* together broke the title over three lines.
 * Trap: the fold is the hero's (`Fold`), height and opacity only, so the dither lanes inside are never scaled.
 *
 * @example
 * ```tsx
 * <SideCard id="answers" title="How your sources answer" icon={PulseIcon} collapsible action={<TestAll />}>
 *   <Lanes />
 * </SideCard>
 * ```
 */
export default function SideCard({ id, title, icon, mark, backdrop, frame, collapsible, action, children }: SideCardProps): ReactNode {
	// State
	const [folded, setFolded] = useState<boolean>(() => readFolded(id));

	// Hooks
	const bodyId = useId();

	// Constants
	const open = !collapsible || !folded;

	// Functions
	function toggle(): void {
		setFolded((prev) => {
			writeFolded(id, !prev);
			return !prev;
		});
	}

	return (
		<section
			aria-label={title}
			className={cn(
				"@container relative isolate overflow-hidden rounded-[22px] border bg-card/75 px-5 py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65",
				frame ? "border-transparent" : "border-border/50",
			)}
		>
			{backdrop && <div className="pointer-events-none absolute inset-x-0 top-0 -z-10">{backdrop}</div>}
			<div className="flex items-center gap-2">
				<SectionTitle
					icon={icon}
					mark={mark}
					size="sm"
					onClick={collapsible ? toggle : undefined}
					className={cn("flex-1", collapsible && "cursor-pointer select-none")}
				>
					{title}
				</SectionTitle>
				{open && action}
				{collapsible && (
					<button
						type="button"
						aria-label={title}
						aria-expanded={open}
						aria-controls={open ? bodyId : undefined}
						onClick={toggle}
						className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<CaretDownIcon aria-hidden weight="bold" className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
					</button>
				)}
			</div>
			<Fold open={open}>
				<div id={bodyId}>{children}</div>
			</Fold>
			{frame}
		</section>
	);
}
