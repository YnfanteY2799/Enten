import { MOVING_CARDS, STILL_CARDS } from "../utils/choices.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfFace from "./ShelfFace.tsx";

import type { LibraryCard, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** How wide a sample is before it is drawn smaller: the wide ones keep the room they have on the shelf. */
const SHAPE: Partial<Record<LibraryCard, string>> = {
	ticket: "top-7 w-80 -ml-40 scale-30",
	catalogue: "top-7 w-80 -ml-40 scale-30",
	spine: "top-1 w-17.5 -ml-7 scale-42",
};
const COVER = "top-1 w-37.5 -ml-18.75 scale-42";
const SHOW: ReadonlyArray<LibraryShow> = ["next", "progress"];

const KINDS = [
	{ kind: "still", cards: STILL_CARDS },
	{ kind: "moving", cards: MOVING_CARDS },
] as const;

/**
 * The eleven card styles as small real cards of one of your own series (D-80).
 *
 * @example
 * ```tsx
 * <CardSamples sample={item} look="poster" onLook={setLook} />
 * ```
 */
export default function CardSamples({ sample, look, onLook }: { sample: LibraryItem; look: LibraryCard; onLook: (look: LibraryCard) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-col gap-4">
			{KINDS.map(({ kind, cards }) => (
				<section key={kind} aria-label={t(`library.cards.${kind}`)}>
					<h3 className="mb-2.25 px-1 text-[12.5px] font-semibold text-muted-foreground">{t(`library.cards.${kind}`)}</h3>
					<div className="grid grid-cols-4 gap-2 max-sm:grid-cols-3">
						{cards.map((card) => (
							<button
								key={card}
								type="button"
								data-card-option={card}
								aria-pressed={card === look}
								onClick={(): void => onLook(card)}
								className={cn(
									FOCUS_RING,
									"overflow-hidden rounded-[14px] border px-1 pt-2 pb-2 text-center transition-colors",
									card === look ? "border-primary shadow-[inset_0_0_0_1px_var(--primary)]" : "border-border/70 hover:border-foreground/40",
								)}
							>
								<span aria-hidden inert className="pointer-events-none relative block h-26 overflow-hidden [&_.lib-track]:hidden">
									<span className={cn("absolute left-1/2 block origin-top", SHAPE[card] ?? COVER)}>
										<ShelfFace item={sample} look={card} layout="grid" show={SHOW} badge={false} />
									</span>
								</span>
								<span className={cn("mt-1.75 block truncate text-[13px] font-semibold", card === look && "text-primary")}>{t(`library.card.${card}`)}</span>
							</button>
						))}
					</div>
				</section>
			))}
		</div>
	);
}
