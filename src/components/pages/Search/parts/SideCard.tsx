import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";
import Fold from "./Fold.tsx";

type SideCardProps = {
	/** Names the card, and the key its folded state is kept under. */
	id: string;
	title: string;
	/** Only a card that holds something folds: an empty one has nothing to put away, so its title is plain text. */
	collapsible: boolean;
	/** Beside the title, outside the fold toggle (Test all). Hidden while folded. */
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
 * The action sits between the title and the caret when the card is wide; in the side column (about 22rem) it goes under the title, which
 * then keeps the row: "Cómo responden tus fuentes" and *Probar todas* together broke the title over three lines.
 * Trap: the fold is the hero's (`Fold`), height and opacity only, so the dither lanes inside are never scaled.
 *
 * @example
 * ```tsx
 * <SideCard id="answers" title="How your sources answer" collapsible action={<TestAll />}>
 *   <Lanes />
 * </SideCard>
 * ```
 */
export default function SideCard({ id, title, collapsible, action, children }: SideCardProps): ReactNode {
	// State
	const [folded, setFolded] = useState<boolean>(() => readFolded(id));

	// Hooks
	const bodyId = useId();

	// Constants
	const open = !collapsible || !folded;
	const heading = "font-heading text-[22px] leading-tight font-semibold text-foreground";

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
			className="@container rounded-[22px] border border-border/50 bg-card/75 px-5 py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65"
		>
			<div
				className={cn(
					"grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 [grid-template-areas:'title_caret']",
					open &&
						action !== undefined &&
						"gap-y-2.5 [grid-template-areas:'title_caret'_'action_action'] @min-[30rem]:grid-cols-[minmax(0,1fr)_auto_auto] @min-[30rem]:gap-x-3 @min-[30rem]:[grid-template-areas:'title_action_caret']",
				)}
			>
				{/* biome-ignore lint/a11y/useKeyWithClickEvents: a mouse shortcut only; the caret at the end of the row is the keyboard's toggle. */}
				<h2 onClick={collapsible ? toggle : undefined} className={cn(heading, "[grid-area:title]", collapsible && "cursor-pointer select-none")}>
					{title}
				</h2>
				{open && action !== undefined && <div className="flex [grid-area:action]">{action}</div>}
				{collapsible && (
					<button
						type="button"
						aria-label={title}
						aria-expanded={open}
						aria-controls={open ? bodyId : undefined}
						onClick={toggle}
						className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors [grid-area:caret] hover:bg-foreground/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<CaretDownIcon aria-hidden weight="bold" className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
					</button>
				)}
			</div>
			<Fold open={open}>
				<div id={bodyId}>{children}</div>
			</Fold>
		</section>
	);
}
