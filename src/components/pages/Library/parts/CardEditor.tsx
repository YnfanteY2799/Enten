import { firstCards, LIBRARY_CARDS, LIBRARY_SHOWS, LIBRARY_SIZES, roomFor, writesNative } from "../utils/choices.ts";
import { ArrowCounterClockwiseIcon, XIcon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { currentSlice, saveSlice } from "@/stores/settingsStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useEffect, useId, useRef, type ReactNode } from "react";
import ShelfFace from "./ShelfFace.tsx";

import type { LibraryCard, LibraryPrefs, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type CardEditorProps = {
	mode: Mode;
	/** Drawn in every style. */
	sample: LibraryItem;
	prefs: LibraryPrefs;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
	onClose: () => void;
};

/** How wide a preview is, so each style keeps its own shape and has room for every line there is. The wide ones are drawn smaller, to have the room they have on the shelf. */
const WIDTH: Record<LibraryCard, string> = {
	poster: "w-19",
	book: "w-21",
	spine: "w-10 [--spine:10rem]",
	banner: "w-full [zoom:0.75]",
	info: "w-full [--info-cover:4.5rem] [zoom:0.75]",
	minimal: "w-full [zoom:0.85]",
};

const TOGGLE =
	"inline-flex h-8.5 cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-medium transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:border-dashed has-disabled:opacity-50";

/**
 * *Edit cards* (D-79): the style, the size and what a card says, drawn with one of your own series. The shelf under it changes with each
 * press. All of it is of this mode, but for the unwatched badge.
 *
 * @example
 * ```tsx
 * <CardEditor mode="anime" sample={item} prefs={prefs} onPrefs={patch} onClose={close} />
 * ```
 */
export default function CardEditor({ mode, sample, prefs, onPrefs, onClose }: CardEditorProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLElement>(null);

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const { view, cardStyle, cardSize, cardShow, unwatchedBadge } = prefs;
	const look = cardStyle[mode];
	const show = cardShow[mode];
	const room = roomFor(look, view);
	const cramped = LIBRARY_SHOWS.filter((one) => !room.includes(one) && !(one === "native" && writesNative(look, view)));
	const why = [
		view !== "grid" && t("library.cards.gridSize"),
		cramped.length > 0 && t("library.cards.noRoom", { card: t(`library.card.${look}`), view }),
		writesNative(look, view) && t("library.cards.native", { card: t(`library.card.${look}`) }),
	].filter(Boolean);

	// Effects
	// The bar that opens it stays in sight while the shelf scrolls, so its own place can be far above.
	useEffect(() => {
		rootRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
	}, []);

	// Functions
	function toggle(one: LibraryShow): void {
		// In the order of the list, whatever the order they are pressed in.
		const next = LIBRARY_SHOWS.filter((other) => (other === one ? !show.includes(one) : show.includes(other)));
		onPrefs({ cardShow: { ...cardShow, [mode]: next } });
	}

	function reset(): void {
		const first = firstCards(mode);
		onPrefs({
			cardStyle: { ...cardStyle, [mode]: first.card },
			cardSize: { ...cardSize, [mode]: first.size },
			cardShow: { ...cardShow, [mode]: first.show },
		});
		showToast({
			key: `cards-${mode}`,
			text: t("library.cards.wasReset", { mode }),
			undo: () => {
				// The other mode can have changed since.
				const now = currentSlice("library");
				saveSlice("library", {
					cardStyle: { ...now.cardStyle, [mode]: look },
					cardSize: { ...now.cardSize, [mode]: cardSize[mode] },
					cardShow: { ...now.cardShow, [mode]: show },
				});
			},
		});
	}

	return (
		<section
			data-card-editor
			aria-labelledby={`${id}-title`}
			ref={rootRef}
			className="@container flex scroll-mt-42 flex-col gap-4 rounded-[20px] border border-border/70 bg-card/80 p-4"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<h2 id={`${id}-title`} className="text-[15px] font-semibold">
					{t("library.cards.title")}
				</h2>
				<p className="text-[13px] text-muted-foreground">{t("library.cards.saved", { mode })}</p>
				<button
					type="button"
					onClick={reset}
					className={cn(FOCUS_RING, "ml-auto inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium hover:bg-foreground/8")}
				>
					<ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5" />
					{t("library.cards.reset")}
				</button>
				<button
					type="button"
					onClick={onClose}
					aria-label={t("library.cards.close")}
					className={cn(FOCUS_RING, "grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-4" />
				</button>
			</div>
			<fieldset className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0 @max-md:grid-cols-2 @min-[50rem]:grid-cols-[1fr_1fr_0.7fr_1.75fr_1.75fr_1.15fr]">
				<legend className="sr-only">{t("library.card.title")}</legend>
				{LIBRARY_CARDS.map((card) => (
					<label
						key={card}
						data-card-option={card}
						className={cn(
							"flex min-w-0 cursor-pointer flex-col gap-2 rounded-[16px] border p-2.5 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
							card === look ? "border-primary bg-primary/8" : "border-border/70 bg-card hover:border-foreground/30",
						)}
					>
						<input
							type="radio"
							value={card}
							name={`${id}-style`}
							className="sr-only"
							checked={card === look}
							onChange={(): void => onPrefs({ cardStyle: { ...cardStyle, [mode]: card } })}
						/>
						<span
							aria-hidden
							className={cn(
								"pointer-events-none grid grid-cols-[minmax(0,1fr)] place-items-center overflow-hidden",
								view === "list" ? "h-18" : "h-57 [&_.line-clamp-2]:line-clamp-1",
							)}
						>
							<span className={view === "list" ? "flex w-full" : cn("block max-w-full", WIDTH[card])}>
								<ShelfFace item={sample} look={card} layout={view} show={show} />
							</span>
						</span>
						<span className="text-center text-[13.5px] font-semibold text-foreground">{t(`library.card.${card}`)}</span>
					</label>
				))}
			</fieldset>
			<div className="flex flex-wrap items-start gap-x-8 gap-y-4">
				<div>
					<p id={`${id}-size`} className="mb-2 text-[13px] font-semibold">
						{t("library.cards.size")}
					</p>
					<Segmented
						value={cardSize[mode]}
						disabled={view !== "grid"}
						aria-labelledby={`${id}-size`}
						onValueChange={(size): void => onPrefs({ cardSize: { ...cardSize, [mode]: size } })}
						options={LIBRARY_SIZES.map((value) => ({ value, label: t(`library.cards.size.${value}`) }))}
					/>
				</div>
				<fieldset className="m-0 min-w-0 flex-1 basis-96 border-0 p-0" aria-describedby={why.length > 0 ? `${id}-why` : undefined}>
					<legend className="mb-2 text-[13px] font-semibold">{t("library.cards.show")}</legend>
					<div className="flex flex-wrap gap-1.5">
						{LIBRARY_SHOWS.map((one) => {
							const fits = room.includes(one);
							const on = fits ? show.includes(one) : one === "native" && writesNative(look, view);
							return (
								<label
									key={one}
									data-card-show={one}
									className={cn(TOGGLE, on ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5")}
								>
									<input type="checkbox" checked={on} disabled={!fits} onChange={(): void => toggle(one)} className="sr-only" />
									{t(`library.cards.show.${one}`, { mode })}
								</label>
							);
						})}
						<label className={cn(TOGGLE, unwatchedBadge ? "border-foreground bg-foreground text-background" : "border-border hover:bg-foreground/5")}>
							<input type="checkbox" className="sr-only" checked={unwatchedBadge} onChange={(): void => onPrefs({ unwatchedBadge: !unwatchedBadge })} />
							{t("settings.library.badge", { mode })}
						</label>
					</div>
				</fieldset>
			</div>
			{why.length > 0 && (
				<p id={`${id}-why`} className="text-[13px] text-pretty text-muted-foreground">
					{why.join(" ")}
				</p>
			)}
		</section>
	);
}
