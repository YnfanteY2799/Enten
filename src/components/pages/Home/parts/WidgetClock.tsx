import { useInkSky } from "@/components/ui/cards/ink/utils/sky.ts";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";
import { MEDIA_QUERIES } from "@/components/ui/animated/overlay/shared/media-queries.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import useCells from "@/components/ui/dither/useCells.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import WidgetCard from "./WidgetCard.tsx";
import useNow from "../utils/useNow.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

const MINUTE = 60_000;
/** Japan keeps one time all year. */
const TOKYO_OFFSET = -9 * 60;

/** How much of the card the words take, and the most they ever do. The sun stands beside them, or over them in the corner of a small card. */
const WORDS = { share: 0.76, most: 340 } as const;
const HORIZON = 0.74;

function greeting(hour: number): "morning" | "afternoon" | "evening" {
	return hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 19 ? "afternoon" : "evening";
}

/** The sky of this hour and season, over a still pond. */
function Sky(): ReactNode {
	// Hooks
	const { theme } = useTheme();
	const { hostRef, cols, rows, cell } = useCells(3);
	const prefersDark = useMediaQuery(MEDIA_QUERIES.PREFERS_DARK);
	const sky = useInkSky({});

	// Constants
	const width = cols * cell;
	const height = rows * cell;
	const dark = theme === "dark" || (theme === "system" && prefersDark);

	return (
		<div ref={hostRef} aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
			{cols > 1 && (
				<PondSky
					sky={sky}
					dark={dark}
					stage={{ width, height, quietTo: Math.round(Math.min(width * WORDS.share, WORDS.most)), gapTo: width, horizon: Math.round(height * HORIZON), cell }}
				/>
			)}
		</div>
	);
}

/**
 * The time and the date under a dithered sky of this hour and season, with the hour in Tokyo, where most of it airs.
 *
 * @example
 * ```tsx
 * <WidgetClock block={block} />
 * ```
 */
export default function WidgetClock({ block }: { block: HomeBlock }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const now = useNow(MINUTE);

	// Constants
	const date = new Date(now);
	const inTokyo = date.getTimezoneOffset() === TOKYO_OFFSET;

	return (
		<WidgetCard block={block} backdrop={<Sky />} className="justify-between gap-4">
			<div>
				<p className="text-[13px] text-foreground/80">{t(`home.widget.clock.${greeting(date.getHours())}`)}</p>
				<time dateTime={date.toISOString()} className="block font-heading text-[clamp(2.5rem,17cqw,4.25rem)] leading-tight font-bold tabular-nums">
					{intl.formatTime(now, { hour: "numeric", minute: "2-digit" })}
				</time>
				<p className="text-[13.5px] font-medium text-foreground/85">{intl.formatDate(now, { weekday: "long", day: "numeric", month: "long" })}</p>
			</div>
			{!inTokyo && (
				<p className="w-fit rounded-full bg-card/80 px-3 py-1.5 text-[12.5px] text-foreground/85 tabular-nums">
					{t("home.widget.clock.tokyo", { time: intl.formatTime(now, { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Tokyo" }) })}
				</p>
			)}
		</WidgetCard>
	);
}
