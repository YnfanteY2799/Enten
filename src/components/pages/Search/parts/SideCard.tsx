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
 * Why the whole title is the button: it is the biggest target in the card, and the caret beside it says what a press does.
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
		<section aria-label={title} className="rounded-[22px] border border-border/50 bg-card/75 px-5 py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65">
			<div className="flex items-start justify-between gap-3">
				{collapsible ? (
					<h2 className="min-w-0">
						<button
							type="button"
							aria-expanded={open}
							aria-controls={open ? bodyId : undefined}
							onClick={toggle}
							className={cn(
								heading,
								"group/fold -mx-1.5 -my-0.5 flex items-start gap-2 rounded-lg px-1.5 py-0.5 text-left focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
							)}
						>
							{title}
							<CaretDownIcon
								aria-hidden
								weight="bold"
								className={cn(
									"mt-1.5 size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover/fold:text-foreground",
									!open && "-rotate-90",
								)}
							/>
						</button>
					</h2>
				) : (
					<h2 className={heading}>{title}</h2>
				)}
				{open && action}
			</div>
			<Fold open={open}>
				<div id={bodyId}>{children}</div>
			</Fold>
		</section>
	);
}
