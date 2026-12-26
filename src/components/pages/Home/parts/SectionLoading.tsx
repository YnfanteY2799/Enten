import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { CARDS, ROW_PAPER, SERIES_GRID, shapeOf } from "../utils/looks.ts";
import { cardOf, holdsReleases } from "../utils/catalog.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/** Enough to show the shape. A section that ends up with fewer does not jump much. */
const SHOWN = 3;

const SHAPE = {
	poster: "rounded-(--pic,18px)",
	banner: "aspect-16/9 rounded-(--pic,24px)",
	info: "aspect-auto h-27 rounded-(--pic,22px)",
	minimal: "aspect-auto h-20 rounded-(--pic,8px)",
} as const;

/**
 * A section on its way, in the shape it will have: dithered cards, tickets or rows.
 *
 * @example
 * ```tsx
 * <SectionLoading block={block} name="Continue watching" />
 * ```
 */
export default function SectionLoading({ block, name }: { block: HomeBlock; name: string }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { layout, limit } = block.config;
	const places = Array.from({ length: Math.min(limit, SHOWN) }, (_, index) => index);
	const ticket = holdsReleases(block.type);
	const style = shapeOf(cardOf(block));
	const label = t("home.loading", { name });

	if (layout === "hero") {
		return (
			<div role="status" aria-label={label}>
				<DitherCard className="aspect-auto h-[26rem] rounded-3xl" />
			</div>
		);
	}

	if (layout === "feature") {
		return (
			<div role="status" aria-label={label} className="grid gap-3 @3xl:h-88 @3xl:auto-rows-fr @3xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
				<DitherCard className="aspect-auto h-64 rounded-(--pic,24px) @3xl:row-span-3 @3xl:h-full" />
				{places.map((index) => (
					<DitherCard key={index} index={index + 1} className="aspect-auto h-19 rounded-(--pic,18px) @3xl:h-full" />
				))}
			</div>
		);
	}

	if (layout === "week") {
		return (
			<div role="status" aria-label={label} className="grid gap-2 @3xl:grid-cols-7">
				{Array.from({ length: 7 }, (_, index) => index).map((index) => (
					<DitherCard key={index} index={index} className={`aspect-auto h-18 rounded-(--pic,18px) @3xl:h-58 ${index >= SHOWN ? "@max-3xl:hidden" : ""}`} />
				))}
			</div>
		);
	}

	if (layout === "deck") {
		return (
			<div role="status" aria-label={label} className="flex gap-3">
				<DitherCard className="aspect-auto h-51 w-34 rounded-(--pic,18px) @2xl:h-75 @2xl:w-50" />
				{places.map((index) => (
					<DitherCard key={index} index={index + 1} className="aspect-auto h-51 w-10 rounded-(--pic,14px) @2xl:h-75" />
				))}
			</div>
		);
	}

	if (layout === "mosaic") {
		return (
			<div role="status" aria-label={label} className="flex gap-[3px] overflow-hidden rounded-(--pic,22px)">
				{Array.from({ length: Math.min(limit, 6) }, (_, index) => index).map((index) => (
					<DitherCard key={index} index={index} className="aspect-auto h-60 rounded-none" />
				))}
			</div>
		);
	}

	if (layout === "ranked") {
		return (
			<div role="status" aria-label={label} className="grid gap-x-6 gap-y-4 @4xl:grid-cols-3">
				{places.map((index) => (
					<DitherCard key={index} index={index} className="aspect-auto h-42 rounded-(--pic,18px)" />
				))}
			</div>
		);
	}

	if (layout === "list" || layout === "timeline" || layout === "compact") {
		return (
			<div role="status" aria-label={label} className={`${ROW_PAPER} flex flex-col gap-3 py-4`}>
				{places.map((index) => (
					<DitherCard key={index} index={index} className={`aspect-auto ${layout === "compact" ? "h-6" : "h-12"}`} />
				))}
			</div>
		);
	}

	if (layout === "carousel" && style === "banner") {
		return (
			<div role="status" aria-label={label} className="flex gap-4 overflow-hidden">
				{places.map((index) => (
					<DitherCard key={index} index={index} className="aspect-16/9 max-w-120 min-w-[min(18rem,82%)] flex-1 rounded-(--pic,24px)" />
				))}
			</div>
		);
	}

	if (style === "spine") {
		return (
			<div role="status" aria-label={label} className="flex items-end gap-1.5 border-b-4 border-foreground/12 px-2">
				{Array.from({ length: limit }, (_, index) => index).map((index) => (
					<DitherCard key={index} index={index} className="aspect-auto h-54 max-w-20 rounded-t-[7px] rounded-b-none" />
				))}
			</div>
		);
	}

	return (
		<div role="status" aria-label={label} className={ticket && style === "info" ? CARDS.ticket : SERIES_GRID[style]}>
			{places.map((index) => (
				<DitherCard key={index} index={index} className={SHAPE[style]} />
			))}
		</div>
	);
}
