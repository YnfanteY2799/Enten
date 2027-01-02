import { useId, useState, type ReactNode } from "react";
import { readFlag, writeFlag } from "@/utils/functions/flags.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import FoldToggle from "./FoldToggle.tsx";
import GlideHeight from "./GlideHeight.tsx";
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

/**
 * A card in the column beside Search (How your sources answer, Plan to Watch). When it holds something, its title folds the body away
 * and back; the choice is kept on this device, per card.
 *
 * The fold toggle is a caret at the end of the title row, where the eye ends the row. The title folds too on a click,
 * as the bigger target; the caret is the one control a keyboard or a screen reader meets, named after the card.
 * The action sits between the title and the caret, round and icon-only in the side column (`CardAction`): with its words there,
 * "Cómo responden tus fuentes" and *Probar todas* together broke the title over three lines.
 * What it holds can change size (a list that loads, a source more): the card glides along (`GlideHeight`).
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
	const [folded, setFolded] = useState<boolean>(() => readFlag(FOLDED_KEY + id));

	// Hooks
	const bodyId = useId();

	// Constants
	const open = !collapsible || !folded;

	// Functions
	function toggle(): void {
		setFolded(!folded);
		writeFlag(FOLDED_KEY + id, !folded);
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
			<GlideHeight>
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
					{collapsible && <FoldToggle label={title} open={open} controls={bodyId} onClick={toggle} />}
				</div>
			</GlideHeight>
			<Fold open={open}>
				<div id={bodyId}>
					<GlideHeight>{children}</GlideHeight>
				</div>
			</Fold>
			{frame}
		</section>
	);
}
