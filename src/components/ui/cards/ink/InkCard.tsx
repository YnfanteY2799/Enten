import { useInkHeroScene } from "./utils/useInkHeroScene.ts";
import { cn } from "@/utils/functions/helpers.ts";
import InkScene from "./parts/InkScene.tsx";
import InkSkyLayer from "./parts/InkSky.tsx";

import type { InkPhase, InkPondBox, InkSceneLevel, InkSeason, InkSky, KoiVarietyId } from "./utils/types.ts";
import type { Hemisphere, Mode } from "@/types/common.ts";
import type { KoiPaletteId } from "./utils/koiPalettes.ts";
import type { ReactNode } from "react";

export type InkCardProps = {
	/** What lies on the pond. Small text over it needs `SMALL_TEXT_WASH` (`utils/textWash.ts`) to stay readable when a koi passes. */
	children: ReactNode;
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
	/** Milliseconds between koi jumps. Default 35000. `0` or `false` turns jumping off. */
	jumpEvery?: number | false;
	/** Change this number (for example 1, 2, 3) to make a koi jump right now. For previews and tests. */
	jumpTrigger?: number;
	/** Where the water is. Leave it out and the whole card is the pond. */
	pond?: InkPondBox;
	/** Draws the sky instead of the built-in one, behind the koi. It gets the hour, season and theme the card resolved. */
	renderSky?: (scene: { sky: InkSky; dark: boolean }) => ReactNode;
	/** The outer box: margins. */
	className?: string;
	/** The card itself: padding, radius. */
	cardClassName?: string;
};

/**
 * The living pond on its own: the mode-tinted card, sky, water and koi, with whatever you lay on top. `InkHero` is this plus a title and an aside.
 *
 * Trap: the motion pauses when the card is off screen or the tab is hidden, and it holds one frame under `prefers-reduced-motion`.
 * Theme, palette, hour and hemisphere come from the app (`useTheme`, the layout context), so a screen passes none of them.
 *
 * @example
 * ```tsx
 * <InkCard glyph="流" cardClassName="p-0">
 *   <SpeedRiver samples={samples} peakBps={peak} />
 * </InkCard>
 * ```
 */
export default function InkCard({
	children,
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
	jumpEvery = 35_000,
	jumpTrigger = 0,
	pond,
	renderSky,
	className,
	cardClassName,
}: InkCardProps): ReactNode {
	// Hooks
	const { hostRefs, overlayRef, sky, dark, school, seed, width, height, active, reduced, clock, lure } = useInkHeroScene({
		time,
		season,
		hour,
		date,
		hemisphere,
		koi,
		koiCount,
		koiPalette,
		seedProp,
		scene,
	});

	return (
		<div className={cn("relative mb-8 max-md:mb-6", className)}>
			<section
				ref={hostRefs}
				data-mode={mode}
				data-ink-phase={sky.phase}
				data-ink-season={sky.season}
				data-ink-koi={school.map((spec) => spec.id).join(" ")}
				className={cn(
					"relative isolate overflow-hidden rounded-[28px] border border-border/70 bg-(--ink-surface) p-8 [--ink-surface:color-mix(in_oklab,var(--primary)_9%,var(--card))]",
					cardClassName,
				)}
			>
				<InkScene
					sky={sky}
					dark={dark}
					level={scene}
					school={school}
					seed={seed}
					width={width}
					height={height}
					active={active}
					reduced={reduced}
					clock={clock}
					jumpEvery={jumpEvery}
					jumpTrigger={jumpTrigger}
					overlayHost={overlayRef}
					lure={lure}
					pondBox={pond ?? { top: 0, height }}
					backdrop={renderSky ? renderSky({ sky, dark }) : <InkSkyLayer sky={sky} dark={dark} clock={clock} calm={scene !== "full"} />}
				/>
				{glyph !== undefined && (
					<span
						aria-hidden
						className="pointer-events-none absolute -right-4 -bottom-16 -z-10 font-heading text-[300px] leading-none font-bold text-foreground/5 select-none max-md:text-[190px]"
					>
						{glyph}
					</span>
				)}
				{children}
			</section>
			{/* A real box, not `clip-path`: clip-path only hides paint, and the jumper and its invisible falling drops still grew the scroll area of the page. */}
			<div aria-hidden className="pointer-events-none absolute inset-x-0 -top-150 bottom-0 z-20 overflow-hidden rounded-b-[28px]">
				<div ref={overlayRef} className="absolute inset-x-0 top-150 bottom-0" />
			</div>
		</div>
	);
}
