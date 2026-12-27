import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { LIBRARY_LAYOUTS } from "../../utils/choices.ts";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Popover } from "@base-ui/react/popover";
import { cn } from "@/utils/functions/helpers.ts";
import { LINK, NAME, NAMED, PICKED } from "./classes.ts";
import CardSamples from "../CardSamples.tsx";
import { useState, type ReactNode } from "react";

import type { LibraryPrefs } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type CardsMenuProps = {
	mode: Mode;
	/** Drawn in every style. */
	sample: LibraryItem;
	prefs: LibraryPrefs;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
	/** Opens *Edit cards*. */
	onEdit: () => void;
};

/**
 * *Cards* on the line over the shelf (D-80): the eleven styles, the layout, and the way to *Edit cards*. Picking a style closes it.
 *
 * @example
 * ```tsx
 * <CardsMenu mode="anime" sample={item} prefs={prefs} onPrefs={patch} onEdit={openEditor} />
 * ```
 */
export default function CardsMenu({ mode, sample, prefs, onPrefs, onEdit }: CardsMenuProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const { cardStyle, view } = prefs;
	const look = cardStyle[mode];

	return (
		<Popover.Root open={open} onOpenChange={setOpen}>
			<span className={NAMED}>
				<span aria-hidden className={NAME}>
					{t("library.cards")}
				</span>
				<Popover.Trigger
					data-cards-menu
					aria-label={t("library.cards.pick", { card: t(`library.card.${look}`) })}
					className={cn(PICKED, "inline-flex items-center gap-2")}
				>
					{t(`library.card.${look}`)}
					<CaretDownIcon aria-hidden weight="bold" className={cn("size-3 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
				</Popover.Trigger>
			</span>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={8} collisionPadding={16} className="z-50 outline-none">
					<Popover.Popup className="w-[min(45rem,calc(100vw-2rem))] origin-(--transform-origin) rounded-[20px] border border-border/70 bg-card p-5 text-foreground shadow-[0_24px_50px_-18px_#000b] transition-[opacity,translate,scale] duration-200 outline-none data-ending-style:opacity-0 data-starting-style:-translate-y-2 data-starting-style:scale-98 data-starting-style:opacity-0 motion-reduce:transition-none">
						<Popover.Title className="sr-only">{t("library.card.title")}</Popover.Title>
						<CardSamples
							look={look}
							sample={sample}
							onLook={(card): void => {
								onPrefs({ cardStyle: { ...cardStyle, [mode]: card } });
								setOpen(false);
							}}
						/>
						<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/70 pt-4">
							<Segmented
								value={view}
								aria-label={t("library.view")}
								onValueChange={(next): void => onPrefs({ view: next })}
								options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
							/>
							<button
								type="button"
								data-edit-cards
								onClick={(): void => {
									setOpen(false);
									onEdit();
								}}
								className={LINK}
							>
								{t("library.cards.title")}
							</button>
							<span className="text-[13px] text-muted-foreground">{t("library.cards.title.hint")}</span>
						</div>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
