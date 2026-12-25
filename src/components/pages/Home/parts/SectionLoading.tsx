import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { CARDS, isWide, ROW_PAPER } from "../utils/looks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/** Enough to show the shape. A section that ends up with fewer does not jump much. */
const SHOWN = 3;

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
	const ticket = block.type === "source_latest" || block.type === "recently_downloaded";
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
				<DitherCard className="aspect-auto h-64 rounded-[24px] @3xl:row-span-3 @3xl:h-full" />
				{places.map((index) => (
					<DitherCard key={index} index={index + 1} className="aspect-auto h-19 rounded-[18px] @3xl:h-full" />
				))}
			</div>
		);
	}

	if (layout === "ranked") {
		return (
			<div role="status" aria-label={label} className="grid gap-x-6 gap-y-4 @4xl:grid-cols-3">
				{places.map((index) => (
					<DitherCard key={index} index={index} className="aspect-auto h-42 rounded-[18px]" />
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

	if (layout === "carousel" && isWide(block.type)) {
		return (
			<div role="status" aria-label={label} className="flex gap-4 overflow-hidden">
				{places.map((index) => (
					<DitherCard key={index} index={index} className="aspect-16/9 max-w-120 min-w-[min(18rem,82%)] flex-1 rounded-[24px]" />
				))}
			</div>
		);
	}

	return (
		<div role="status" aria-label={label} className={ticket ? CARDS.ticket : isWide(block.type) ? CARDS.wide : CARDS.cover}>
			{places.map((index) => (
				<DitherCard
					key={index}
					index={index}
					className={ticket ? "aspect-auto h-25 rounded-[22px]" : isWide(block.type) ? "aspect-16/9 rounded-[24px]" : "rounded-[18px]"}
				/>
			))}
		</div>
	);
}
