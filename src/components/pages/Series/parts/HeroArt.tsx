import { m, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";

type HeroArtProps = {
	series: SeriesCard;
	scrollY: MotionValue<number>;
	/** Only its colours, out of focus: a manga's title stands in the middle, where the art would be. */
	soft?: boolean;
};

/** How far down the page the art is gone. */
const GONE_PX = 560;

/** The art fades into the page at its foot, and toward the title on its left. The title keeps its width in a narrow window, so the stops do too. */
const FADE =
	"linear-gradient(to bottom, black 45%, transparent 97%), linear-gradient(to right, transparent 4%, rgb(0 0 0 / 0.2) max(40%, 580px), black max(72%, 940px))";

/**
 * A series' key art behind the top of its page. It moves slower than the page, grows a little and fades as the page scrolls. Without a
 * banner the cover stands in, out of focus.
 *
 * @example
 * ```tsx
 * <HeroArt series={detail.series} scrollY={scrollY} />
 * ```
 */
export default function HeroArt({ series, scrollY, soft = false }: HeroArtProps): ReactNode {
	// State
	const [broken, setBroken] = useState<boolean>(false);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const y = useTransform(scrollY, [0, GONE_PX], [0, GONE_PX * 0.4]);
	const scale = useTransform(scrollY, [0, GONE_PX], [1, 1.08]);
	const opacity = useTransform(scrollY, [0, GONE_PX], [1, 0]);

	// Constants
	const { banner, cover } = series;
	const sharp = banner !== null && !soft;
	const src = broken ? null : sharp ? banner : (cover ?? banner);
	if (!src) return null;

	return (
		<div aria-hidden data-series-art className="pointer-events-none absolute inset-x-0 top-0 h-160 overflow-clip">
			<m.div style={reduce ? { opacity } : { y, scale, opacity }} className="size-full origin-top">
				<img
					src={src}
					alt=""
					decoding="async"
					draggable={false}
					referrerPolicy="no-referrer"
					onError={(): void => setBroken(true)}
					style={{ maskImage: FADE, maskComposite: "intersect" }}
					className={cn("size-full object-cover object-[50%_25%]", sharp ? "opacity-90 dark:opacity-75" : "scale-110 opacity-60 blur-2xl")}
				/>
			</m.div>
		</div>
	);
}
