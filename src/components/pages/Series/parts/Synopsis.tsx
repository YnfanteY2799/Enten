import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";

/** What shows before *Read more*. */
const FOLDED_PX = 84;

/**
 * What the series is about. A long text shows its first lines, with *Read more*. While AniList is asked for it, its place is kept.
 *
 * @example
 * ```tsx
 * <Synopsis detail={detail} />
 * ```
 */
export default function Synopsis({ detail }: { detail: SeriesDetail }): ReactNode {
	const { synopsis, anilist } = detail;

	// Refs
	const textRef = useRef<HTMLParagraphElement>(null);

	// State
	const [open, setOpen] = useState<boolean>(false);
	const [long, setLong] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new text is measured again.
	useLayoutEffect(() => {
		setLong((textRef.current?.scrollHeight ?? 0) > FOLDED_PX + 24);
	}, [synopsis]);

	if (!synopsis) {
		if (anilist === "asking")
			return (
				<div role="status" aria-label={t("series.asking")}>
					<DitherCard className="aspect-auto h-21 max-w-[70ch] rounded-2xl" />
				</div>
			);
		return anilist === "failed" ? <p className="text-[14.5px] text-muted-foreground">{t("series.anilist.failed")}</p> : null;
	}

	return (
		<section aria-label={t("series.synopsis")}>
			<p
				ref={textRef}
				style={{ maxHeight: long && !open ? FOLDED_PX : undefined }}
				className={cn(
					"max-w-[70ch] overflow-hidden text-[16px] leading-[1.75] whitespace-pre-line text-foreground/85",
					long && !open && "mask-[linear-gradient(to_bottom,black_45%,transparent)]",
				)}
			>
				{synopsis}
			</p>
			{long && (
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
