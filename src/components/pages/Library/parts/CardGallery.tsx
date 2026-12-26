import { CardsIcon, XIcon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { LIBRARY_CARDS, LIBRARY_LAYOUTS } from "../utils/choices.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";
import ShelfFace from "./ShelfFace.tsx";

import type { LibraryCard, LibraryLayout } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type CardGalleryProps = {
	mode: Mode;
	/** Drawn in every style. */
	sample: LibraryItem;
	picked: LibraryCard;
	/** The layout the shelf has now: the previews start in it. */
	layout: LibraryLayout;
	onPick: (card: LibraryCard) => void;
	onClose: () => void;
};

/** How wide a preview is, so each style keeps its own shape. */
const WIDTH: Record<LibraryCard, string> = { poster: "w-24", spine: "w-12", banner: "w-full", info: "w-full", minimal: "w-full" };

/**
 * *Card style* (F172): the five of them on one of your own series, in the layout you want to see them in. A pick is saved for this mode only.
 *
 * @example
 * ```tsx
 * <CardGallery mode="anime" sample={item} picked="poster" layout="grid" onPick={setStyle} onClose={close} />
 * ```
 */
export default function CardGallery({ mode, sample, picked, layout, onPick, onClose }: CardGalleryProps): ReactNode {
	// State
	const [shown, setShown] = useState<LibraryLayout>(layout);

	// Hooks
	const t = useT();
	const name = useId();

	return (
		<section data-card-gallery aria-label={t("library.card.title")} className="rounded-[20px] border border-border/70 bg-card/80 p-4">
			<div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
				<h2 className="flex items-center gap-2 text-[14.5px] font-semibold">
					<CardsIcon aria-hidden weight="duotone" className="size-4.5 text-primary" />
					{t("library.card.title")}
				</h2>
				<Segmented
					size="xs"
					value={shown}
					onValueChange={setShown}
					aria-label={t("library.card.previewIn")}
					options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
				/>
				<p className="text-[12.5px] text-muted-foreground">{t("library.card.saved", { mode })}</p>
				<button
					type="button"
					onClick={onClose}
					aria-label={t("library.card.close")}
					className={cn(FOCUS_RING, "ml-auto grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-4" />
				</button>
			</div>
			<fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3 border-0 p-0">
				<legend className="sr-only">{t("library.card.title")}</legend>
				{LIBRARY_CARDS.map((card) => (
					<label
						key={card}
						data-card-option={card}
						className={cn(
							"flex min-w-0 cursor-pointer flex-col gap-2.5 rounded-[16px] border p-3 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
							card === picked ? "border-primary bg-primary/8" : "border-border/70 bg-card hover:border-foreground/30",
						)}
					>
						<input type="radio" name={name} value={card} checked={card === picked} onChange={(): void => onPick(card)} className="sr-only" />
						<span
							aria-hidden
							className={cn("pointer-events-none grid grid-cols-[minmax(0,1fr)] place-items-center overflow-hidden", shown === "list" ? "h-18" : "h-58")}
						>
							<span className={shown === "list" ? "flex w-full" : cn("block max-w-full", WIDTH[card])}>
								<ShelfFace item={sample} look={card} layout={shown} />
							</span>
						</span>
						<span>
							<span className="block text-[13.5px] font-semibold text-foreground">{t(`library.card.${card}`)}</span>
							<span className="block text-[12.5px] text-muted-foreground">{t(`library.card.${card}.say`)}</span>
						</span>
					</label>
				))}
			</fieldset>
		</section>
	);
}
