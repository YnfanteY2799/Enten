import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, TextAlignLeftIcon } from "@phosphor-icons/react";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD } from "./card.ts";
import HiddenSynopsis from "./HiddenSynopsis.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

/** What shows before *Read more*. */
const FOLDED_PX = 84;

/**
 * *Synopsis*: what the series is about, as wide as the page. A long text shows its first lines, with *Read more*. While the main tracker is asked for it, its place is kept.
 * With the spoiler shield on it waits behind *Show it* (F46).
 *
 * @example
 * ```tsx
 * <Synopsis page={page} />
 * ```
 */
export default function Synopsis({ page }: { page: SeriesPageModel }): ReactNode {
	const { shield, item } = page;
	const { synopsis, freshness, series } = page.detail;
	const seriesId = series.seriesId ?? 0;

	// Refs
	const textRef = useRef<HTMLParagraphElement>(null);

	// State
	const [open, setOpen] = useState<boolean>(false);
	const [long, setLong] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const folded = long && !open;
	const hidden = synopsis !== null && shield.hidesSynopsis(seriesId, item !== null);

	// Effects
	// How many lines it has depends on the text and on how wide the page is.
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new text is measured again.
	useLayoutEffect(() => {
		const text = textRef.current;
		if (!text) return;
		const measure = (): void => setLong(text.scrollHeight > FOLDED_PX + 24);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(text);
		return () => observer.disconnect();
	}, [synopsis, hidden]);

	// Functions
	function renderText(): ReactNode {
		if (hidden) return <HiddenSynopsis onShow={(): void => shield.show(seriesId, true)} />;
		if (synopsis)
			return (
				<m.div
					initial={false}
					// The height is meant, as in `FoldBox`: a scale would squash the text.
					// react-doctor-disable-next-line react-doctor/no-layout-property-animation
					animate={{ height: folded ? FOLDED_PX : "auto" }}
					transition={reduce ? { duration: 0 } : { duration: 0.36, ease: MOTION_EASE_SMOOTH }}
					className={cn("overflow-hidden", folded && "mask-[linear-gradient(to_bottom,black_45%,transparent)]")}
				>
					<p ref={textRef} className="text-[16px] leading-[1.75] whitespace-pre-line text-foreground/85">
						{synopsis}
					</p>
				</m.div>
			);
		if (freshness === "failed") return <p className="text-[14.5px] text-muted-foreground">{t("series.anilist.failed")}</p>;
		return (
			<div role="status" aria-label={t("series.asking")}>
				<DitherCard className="aspect-auto h-21 rounded-2xl" />
			</div>
		);
	}

	if (!synopsis && (freshness === "fresh" || freshness === "unknown")) return null;
	return (
		<section aria-labelledby="series-synopsis" className={cn(CARD, "px-5 pt-4 pb-5")}>
			<SectionTitle id="series-synopsis" icon={TextAlignLeftIcon} mark="あらすじ" className="mb-2.5">
				{t("series.synopsis")}
			</SectionTitle>
			{renderText()}
			{long && !hidden && (
				<button
					type="button"
					aria-expanded={open}
					onClick={(): void => setOpen((prev) => !prev)}
					className={cn(FOCUS_RING, "mt-1.5 inline-flex items-center gap-1.5 rounded-md text-[14px] font-semibold text-primary")}
				>
					{t(open ? "series.synopsis.less" : "series.synopsis.more")}
					<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
				</button>
			)}
		</section>
	);
}
