import { MEDIA_QUERIES } from "@/components/ui/animated/overlay/shared/media-queries.ts";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { useOptionalLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useMeasure from "@/utils/hooks/useMeasure.ts";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";
import useMergedRefs from "@/utils/hooks/useMergedRefs.ts";
import { m, useInView, useMotionValue, usePageInView, useReducedMotion } from "motion/react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import InkScene, { STILL_T } from "./parts/InkScene.tsx";
import { makeKoiSchool } from "./utils/koi.ts";
import { useInkSky } from "./utils/sky.ts";

import type { Hemisphere, Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { KoiPaletteId } from "./utils/koiPalettes.ts";
import type { InkPhase, InkSceneLevel, InkSeason, KoiVarietyId } from "./utils/types.ts";

export type InkHeroProps = {
	/** Small uppercase line above the title. */
	eyebrow?: ReactNode;
	/** The headline. Wrap the accented part in `InkAccent`. */
	title: ReactNode;
	/** The paragraph under the title. Hidden below `md` unless `descriptionOnMobile`. */
	children?: ReactNode;
	/** Right side card (status card, stats, a button row). Drops under the text below `lg`. */
	aside?: ReactNode;
	/** Giant faint character in the corner, like 源. */
	glyph?: string;
	/** Pins `data-mode` on the card. Leave it out to follow the app. */
	mode?: Mode;
	/** Pin the time of day. `auto` follows the clock. */
	time?: InkPhase | "auto";
	/** Pin the season. `auto` follows the date. */
	season?: InkSeason | "auto";
	/** Pin a wall-clock hour (0 to 24, fractions allowed). Wins over `time` for the sun position. Defaults to the sidebar's hour override, if one is set. */
	hour?: number;
	/** Pin the date. Mostly for tests. */
	date?: Date;
	/** Defaults to the app's hemisphere setting, or north outside the app layout. */
	hemisphere?: Hemisphere;
	/** `true`: a random variety each mount, classic or palette. An id pins it (any of the 27). `false`: empty water. */
	koi?: boolean | KoiVarietyId;
	koiCount?: 1 | 2;
	/**
	 * Favour the palette koi of one Enten palette. `auto` follows the app palette (`useTheme`). Leave it out and no palette is favoured.
	 * It only tilts the random pick: a pinned `koi` id ignores it.
	 */
	koiPalette?: KoiPaletteId | "auto";
	/** Same seed, same koi, same layout. Leave out for a fresh one each mount. */
	seed?: number;
	/** `full`: everything. `calm`: sky, ripples and koi. `still`: the same, held on one frame. */
	scene?: InkSceneLevel;
	titleAs?: "h1" | "h2";
	descriptionOnMobile?: boolean;
	/** Milliseconds between koi jumps. Default 35000. `0` or `false` turns jumping off. */
	jumpEvery?: number | false;
	/** Change this number (for example 1, 2, 3) to make a koi jump right now. For previews and tests. */
	jumpTrigger?: number;
	className?: string;
};

/**
 * A soft wash of the card surface behind the text block, so the eyebrow, title and description stay readable when a koi or a bright sky
 * passes behind them.
 *
 * Why a wash and not a blend mode: `mix-blend-mode` changes the letters' colour with whatever swims under them, so the accent can lose its
 * palette colour, and it cannot promise a contrast ratio. A wash of the surface colour pulls the background toward the surface the text was
 * designed for: at 92% even a white koi under dark-theme text stays above the RC-13 targets (4.5:1 for the eyebrow and description, 3:1 for the
 * large title and accent).
 * Trap: it sits at `-z-[5]`, above the scene (`-z-10`) and below the text, and inside the card, so the jump overlay (`z-20`) stays above it.
 * On phones the text block spans the full width, so the wash holds full strength further across (`max-md`).
 *
 * @example
 * ```tsx
 * <InkTextWash />
 * ```
 */
function InkTextWash(): ReactNode {
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute inset-0 -z-[5] bg-[linear-gradient(to_right,color-mix(in_srgb,color-mix(in_oklab,var(--primary)_9%,var(--card))_92%,transparent)_0%,color-mix(in_srgb,color-mix(in_oklab,var(--primary)_9%,var(--card))_92%,transparent)_42%,transparent_64%)] max-md:bg-[linear-gradient(to_right,color-mix(in_srgb,color-mix(in_oklab,var(--primary)_9%,var(--card))_92%,transparent)_0%,color-mix(in_srgb,color-mix(in_oklab,var(--primary)_9%,var(--card))_92%,transparent)_70%,transparent_100%)]"
		/>
	);
}

/**
 * The part of a hero title that takes the mode ink (`--primary`).
 *
 * @example
 * ```tsx
 * <InkHero title={<>Nine sources on, <InkAccent>all answering</InkAccent></>} />
 * ```
 */
export function InkAccent({ children }: { children: ReactNode }): ReactNode {
	return <em className="text-primary not-italic">{children}</em>;
}

/**
 * The ink hero card: a title block and an optional aside over a living pond. The sky follows the hour and the season,
 * and a random koi swims through it, bursting, gliding, and now and then jumping clean out of the card.
 *
 * Why one component: Sources, Following, Library, Downloads, Search, Music, History, For you and Stats share this shape, so each screen
 * supplies words and an aside and nothing else.
 * Trap: the motion pauses when the card is off screen or the tab is hidden, and it holds one frame under `prefers-reduced-motion`.
 * Theme, palette, hour and hemisphere come from the app (`useTheme`, the layout context), so a screen passes none of them.
 * Props `time`, `season`, `hour`, `date`, `seed` and `koi` exist for previews and tests; real screens leave them out.
 *
 * @example
 * ```tsx
 * <InkHero eyebrow="Sources" glyph="源" title={<>Nine sources on, <InkAccent>all answering</InkAccent></>} aside={<StatusCard />}>
 *   Search asks every source that is switched on.
 * </InkHero>
 * ```
 */
export default function InkHero({
	eyebrow,
	title,
	children,
	aside,
	glyph,
	mode,
	time,
	season,
	hour,
	date,
	hemisphere,
	koi = true,
	koiCount = 1,
	koiPalette,
	seed: seedProp,
	scene = "full",
	titleAs: Title = "h2",
	descriptionOnMobile = false,
	jumpEvery = 35_000,
	jumpTrigger = 0,
	className,
}: InkHeroProps): ReactNode {
	// Refs
	const hostRef = useRef<HTMLElement>(null);
	const overlayRef = useRef<HTMLDivElement>(null);

	// State
	// Not reproducible on purpose: a fresh koi each mount is the point.
	const [mountSeed] = useState<number>(() => Math.floor(Math.random() * 2 ** 31));

	// Hooks
	const layout = useOptionalLayout();
	const { theme, palette } = useTheme();
	const prefersDark = useMediaQuery(MEDIA_QUERIES.PREFERS_DARK);
	const [measureRef, rect] = useMeasure<HTMLElement>();
	const inView = useInView(hostRef, { margin: "120px" });
	const pageVisible = usePageInView();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const seed = seedProp ?? mountSeed;
	const favour = koiPalette === "auto" ? palette : koiPalette;
	const dark = theme === "dark" || (theme === "system" && prefersDark);
	const held = reduced || scene === "still";
	const active = inView && pageVisible !== false;

	// Dependant Hooks
	const sky = useInkSky({ date, hour: hour ?? layout?.hour ?? undefined, time, season, hemisphere: hemisphere ?? layout?.hemisphere ?? "north" });
	const hostRefs = useMergedRefs(hostRef, measureRef);
	const clock = useMotionValue<number>(held ? STILL_T : 4 + (seed % 1000) / 25);

	// Memoized Constants
	const school = useMemo(() => makeKoiSchool(seed, koi, koiCount, favour), [seed, koi, koiCount, favour]);

	return (
		<div className={cn("relative mb-8 max-md:mb-6", className)}>
			<section
				ref={hostRefs}
				data-mode={mode}
				data-ink-phase={sky.phase}
				data-ink-season={sky.season}
				data-ink-koi={school.map((spec) => spec.id).join(" ")}
				className={cn("relative isolate overflow-hidden rounded-[28px] border border-border/70 bg-[color-mix(in_oklab,var(--primary)_9%,var(--card))] p-8")}
			>
				<InkScene
					sky={sky}
					dark={dark}
					level={scene}
					school={school}
					seed={seed}
					width={Math.round(rect.width)}
					height={Math.round(rect.height)}
					active={active}
					reduced={reduced}
					clock={clock}
					jumpEvery={jumpEvery}
					jumpTrigger={jumpTrigger}
					overlayHost={overlayRef}
				/>
				<InkTextWash />
				{glyph !== undefined && (
					<span
						aria-hidden
						className="pointer-events-none absolute -right-4 -bottom-16 -z-10 font-heading text-[300px] leading-none font-bold text-foreground/5 select-none max-md:text-[190px]"
					>
						{glyph}
					</span>
				)}
				<div className={cn("grid items-center gap-8 max-lg:grid-cols-1", aside === undefined ? "grid-cols-1" : "grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
					<div className="min-w-0">
						{eyebrow !== undefined && <div className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">{eyebrow}</div>}
						<Title className="mt-3 font-heading text-[42px] leading-[1.1] font-bold text-balance max-md:text-[28px]">{title}</Title>
						{children !== undefined && (
							<p className={cn("mt-3 max-w-[50ch] text-[15px] leading-relaxed text-muted-foreground", !descriptionOnMobile && "max-md:hidden")}>{children}</p>
						)}
					</div>
					{aside !== undefined && (
						<m.div
							initial={reduced ? false : { opacity: 0, y: 14 }}
							animate={{ opacity: 1, y: 0 }}
							transition={{ duration: 0.5, delay: 0.12, ease: MOTION_EASE_OUT }}
						>
							{aside}
						</m.div>
					)}
				</div>
			</section>
			{/* A real box, not `clip-path`: clip-path only hides paint, and the jumper and its invisible falling drops still grew the scroll area of the page. */}
			<div aria-hidden className="pointer-events-none absolute inset-x-0 -top-[600px] bottom-0 z-20 overflow-hidden rounded-b-[28px]">
				<div ref={overlayRef} className="absolute inset-x-0 top-[600px] bottom-0" />
			</div>
		</div>
	);
}
