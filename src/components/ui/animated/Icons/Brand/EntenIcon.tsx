import { LazyMotion, domMin, m } from "motion/react";
import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/utils/functions/helpers.ts";
import "./enten-icon.css";
import { FULL_ART, GLYPH_ART, GLYPH_BELOW_PX } from "./enten-icon-art.ts";
import type { EntranceAnimation } from "./enten-icon-entrance.ts";
import { SCENIC_SLIDE } from "./enten-icon-entrance-scenic.ts";
import { UKIYOE_SLIDE } from "./enten-icon-entrance-ukiyoe.ts";
import { DEFAULT_CLICK_STYLE, resolveClickStyle, type ClickAnimation } from "./enten-icon-click.ts";
import { DEFAULT_TURN_SECONDS } from "./enten-icon-motion.ts";
import { DEFAULT_BREAK_INTERVAL } from "./enten-icon-break-loop.ts";
import { useEntenIconMotion, type EntenIconDebug } from "./use-enten-icon-motion.ts";
import { useEntenIconPress, type EntenIconClickEvent } from "./use-enten-icon-press.ts";
import { createEntenIconIds, toUrl } from "./enten-icon-svg.ts";
import EntenIconDefs from "./parts/EntenIconDefs.tsx";
import { DropletLayer, InkDropLayer, RippleLayer, SlashLayer, ZanSealLayer } from "./parts/ClickEffects.tsx";
import BladeLayer from "./parts/BladeLayer.tsx";
import { ClashBackLayer, ClashFrontLayer } from "./parts/ClashLayers.tsx";
import { SwordDefs } from "./parts/SwordArt.tsx";
import KoiLayer from "./parts/KoiLayer.tsx";
import LayerSvg from "./parts/LayerSvg.tsx";
import PaperTile from "./parts/PaperTile.tsx";
import { ClickStyleContext, VariantContext, type EntenIconVariant } from "./parts/variant-context.ts";
import { PrintBackLayer, PrintFrontLayer } from "./parts/UkiyoeLayers.tsx";

/** The scenic entrances slide the katana in as it is drawn, so its draw mask starts that far back. */
function getDrawLead(entrance: EntranceAnimation, intro: boolean): number {
	return !intro ? 0 : { simple: 0, scenic: SCENIC_SLIDE, scenicUkiyoE: UKIYOE_SLIDE }[entrance];
}

const entenIconVariants = cva(
	"relative inline-flex shrink-0 rounded-[22%] outline-hidden outline-offset-4 select-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-solid",
	{
		variants: {
			size: { xs: "size-4", sm: "size-5", md: "size-6", lg: "size-8", xl: "size-12", "2xl": "size-16", "3xl": "size-24", "4xl": "size-32", "5xl": "size-48" },
			interactive: { true: "cursor-pointer touch-manipulation", false: "" },
		},
		defaultVariants: { size: "xl", interactive: false },
	},
);

type EntenIconSize = NonNullable<VariantProps<typeof entenIconVariants>["size"]>;

/** Pixel size of each `size` variant (Tailwind `size-*` × 4), used to pick the optical drawing. */
const SIZE_PX: Record<EntenIconSize, number> = { xs: 16, sm: 20, md: 24, lg: 32, xl: 48, "2xl": 64, "3xl": 96, "4xl": 128, "5xl": 192 };

export type EntenIconTheme = "auto" | "light" | "dark" | "system";
export type { EntenIconVariant };
export type { ClickAnimation, ClickStyle } from "./enten-icon-click.ts";

/**
 * The rendered width of the icon (px), followed with a `ResizeObserver`, so `optical="auto"` picks the right drawing
 * when the icon is sized with `className` instead of `size`. `null` until measured (then the `size` variant decides).
 */
function useRenderedWidth(ref: RefObject<HTMLSpanElement | null>, isEnabled: boolean): number | null {
	const [width, setWidth] = useState<number | null>(null);
	useLayoutEffect(() => {
		const element = ref.current;
		if (!isEnabled || !element) return;
		setWidth(element.offsetWidth || null);
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(entry.contentRect.width || null);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref, isEnabled]);
	return width;
}

export type EntenIconProps = {
	/** Named size, same scale as the LISS icons (`xs` 16px … `5xl` 192px). @default "xl" */
	size?: EntenIconSize;
	className?: string;
	/** Skip all motion and render the finished icon. Reduced-motion users always get the static icon. */
	noAnimation?: boolean;
	/** Start the intro when the icon first scrolls into view; `false` starts it on mount. @default true */
	animateInView?: boolean;
	/** Play an entrance when the icon starts. `false` skips it: the finished icon is there from the first frame. @default true */
	intro?: boolean;
	/**
	 * Which entrance `intro` plays. `simple`: the circle paints on, the katana is drawn on with a flash (2 s).
	 * `scenic`: an ink drop blooms into the disc, the black koi whirls in, Magatsumi cuts it and it heals (2 s, more dramatic).
	 * `scenicUkiyoE`: the icon is printed as a woodblock print (keyblock, bokashi sky, mist, Hokusai's great wave, the
	 * vermilion sun), the black koi leaps out of the wave, Magatsumi cuts the wave, a 淵天 seal is stamped, and the print
	 * dissolves into the icon (2.6 s, the showpiece). All end in the same steady spin. Reduced motion and `noAnimation` show the finished icon for either. @default "simple"
	 */
	entranceAnimation?: EntranceAnimation;
	/** Keep the koi spinning after the intro. @default true */
	spin?: boolean;
	/** Seconds per full koi turn. @default 10 */
	turnSeconds?: number;
	/**
	 * Swords in a loop: once the koi are spinning, every `breakInterval` the other blade arrives and breaks the one in the
	 * slot, forever. First Enten rises from the abyss (an ink vortex, three goldfish spiralling in) and swings across
	 * Magatsumi, which snaps into shards; next Magatsumi returns in a red-and-black surge of calamity, thrusts down its own
	 * axis and breaks Enten. Each clash takes 1.5 s; the koi spin runs on untouched. Clicks during a clash only squash.
	 * Reduced motion and `noAnimation` skip the loop (the still icon keeps Magatsumi). @default false
	 */
	breakLoop?: boolean;
	/** Milliseconds between clashes in the break loop (at least 2000). @default 7000 */
	breakInterval?: number;
	/**
	 * The look. `ink`: the sumi-e painting on washi. `ukiyoe`: the same mark as a woodblock print: flat colour blocks inside
	 * indigo keylines, a bokashi Prussian-blue sky, mist bands, Hokusai's great wave rolling under the yin-yang, the red koi
	 * as the sun, a 淵天 seal, and the swords in flat colour. Everything else (spin, click, entrances, `breakLoop`, dark
	 * mode, the glyph) works the same; with `entranceAnimation="scenicUkiyoE"` the entrance ends in this print instead of
	 * dissolving it. @default "ink"
	 */
	variant?: EntenIconVariant;
	/**
	 * Optical size: `auto` uses the glyph drawing (thicker blade, solid fins) below 72px of rendered width (measured, so it
	 * also works when sized with `className`). @default "auto"
	 */
	optical?: "auto" | "large" | "small";
	/** Accessible name. Pass `null` to mark the icon decorative. @default "Enten" */
	title?: string | null;
	/**
	 * The press/click animation. The icon squashes while pressed; on release it plays one of three clicks (rapid clicks
	 * stack; reduced motion gets a short opacity pulse instead):
	 * - `"sm"`: the original (v6.9): the koi take one extra turn, a glint runs down the blade, one ink ring and six
	 *   droplets spread. About 1 s.
	 * - `"md"`: the iai draw: the koi wind up and whip one extra turn, a brush-stroke slash sweeps along the blade (a
	 *   carved keyline in the ukiyo-e look), the halves part along the cut and snap back, a glint runs down the blade, an
	 *   ink ring (wave foam) and droplets spread, a small 斬 seal flashes. About 0.6 s.
	 * - `"lg"`: the same draw, inkier: a heavy wet slash that soaks into the paper, an ink halo and a bold enso ring,
	 *   sumi splatter, a big 斬 hanko stamped in, a bigger whip; in the ukiyo-e look the great wave heaves up and throws
	 *   spray, and the splatter turns to foam. Under 1 s.
	 *
	 * `true` is the same as `"md"`; `false` turns the click animation off (the handler still fires). @default "md"
	 */
	clickAnimation?: ClickAnimation;
	/** When passed, the icon becomes a button (role, Enter/Space, focus ring) and the handler also receives keyboard activations. */
	onClick?: (event: EntenIconClickEvent) => void;
	/**
	 * Colour theme. `auto` follows the app (Enten's `<html class="dark">`, so it switches instantly with the rest of the UI);
	 * `light` / `dark` force one; `system` follows the OS setting instead of the app. @default "auto"
	 */
	theme?: EntenIconTheme;
	/** Test/recording hook: render this time (and synthetic clicks) and disable the internal clock. */
	debug?: EntenIconDebug;
	/** Skip the washi / print paper tile so the mark sits on whatever is behind the icon. @default false */
	transparentBg?: boolean;
};

/**
 * Enten brand mark: a koi yin-yang (淵天) cut by Magatsumi, on a washi tile (a deep ink tile in dark mode). Pure SVG, drawn from code (no image files).
 *
 * Light/dark follows the app: every colour is a CSS variable set per theme in `enten-icon.css` (imported here), keyed on the same
 * `.dark` class as Tailwind's `dark:` variant. A theme switch re-colours the icon in place: no React render, no remount.
 *
 * On mount (or when first scrolled into view) an entrance plays (`entranceAnimation`): `simple` paints the circle on
 * clockwise and draws the katana pommel → tip with a slash flash; `scenic` drops an ink drop that blooms into the disc,
 * whirls the black koi in, cuts the disc with Magatsumi and heals it; `scenicUkiyoE` pulls the icon as a woodblock print
 * with Hokusai's great wave, out of which the black koi leaps. Either way the koi then settle into a smooth spin
 * (one turn per 10 s) with a blade glint every 5 s. With `breakLoop`, Enten and Magatsumi then take turns breaking each
 * other every 7 s. The spin (and the loop) pauses
 * while off screen. Click, tap or Enter/Space plays an iai draw (see `clickAnimation`). `variant="ukiyoe"` turns the
 * whole mark into a woodblock print. Reduced motion and `noAnimation` paint the finished mark (reduced motion gets a
 * short opacity pulse on click).
 *
 * @example
 * ```tsx
 * <EntenIcon size="xl" />
 * <EntenIcon size="2xl" entranceAnimation="scenic" onClick={openApp} />
 * <EntenIcon size="5xl" entranceAnimation="scenicUkiyoE" />
 * <EntenIcon size="5xl" entranceAnimation="scenic" breakLoop />
 * <EntenIcon size="5xl" variant="ukiyoe" entranceAnimation="scenicUkiyoE" breakLoop />
 * ```
 */
export default memo(function EntenIcon(props: EntenIconProps): ReactNode {
	// Props
	const {
		className,
		spin = true,
		size = "xl",
		intro = true,
		breakLoop = false,
		noAnimation = false,
		animateInView = true,
		entranceAnimation = "simple",
		turnSeconds = DEFAULT_TURN_SECONDS,
		breakInterval = DEFAULT_BREAK_INTERVAL * 1000,
	} = props;
	const {
		optical = "auto",
		variant = "ink",
		title = "Enten",
		clickAnimation = DEFAULT_CLICK_STYLE,
		theme = "auto",
		transparentBg = false,
		onClick,
		debug,
	} = props;

	// Refs
	const ref = useRef<HTMLSpanElement>(null);

	// Hooks
	const uid = useId();
	const renderedWidth = useRenderedWidth(ref, optical === "auto");

	// Constants
	const opticalWidth = renderedWidth ?? SIZE_PX[size];
	const isGlyph = optical === "small" || (optical === "auto" && opticalWidth < GLYPH_BELOW_PX);
	const art = isGlyph ? GLYPH_ART : FULL_ART;
	const isInteractive = Boolean(onClick);
	// A button when clickable, an image when it has a name, otherwise decorative.
	const a11yProps: HTMLAttributes<HTMLSpanElement> = isInteractive
		? { role: "button", "aria-label": title ?? "Enten", tabIndex: 0 }
		: title === null
			? { "aria-hidden": true }
			: { role: "img", "aria-label": title };

	const clickStyle = resolveClickStyle(clickAnimation);

	// Dependant Hooks
	const { values, sim, shouldAnimate, prefersReducedMotion, canPlayClick } = useEntenIconMotion({
		ref,
		art,
		noAnimation,
		animateInView,
		intro,
		entranceAnimation,
		spin,
		turnSeconds,
		breakLoop,
		breakInterval: breakInterval / 1000,
		variant,
		clickStyle: clickStyle ?? DEFAULT_CLICK_STYLE,
		debug,
	});

	const pressHandlers = useEntenIconPress({
		sim,
		clickAnimation: clickStyle !== null && !debug,
		animated: !noAnimation,
		shouldAnimate,
		prefersReducedMotion,
		canPlayClick,
		onClick,
	});

	// Memoized Constants
	const ids = useMemo(() => createEntenIconIds(uid), [uid]);

	return (
		<span
			ref={ref}
			className={cn("enten-icon", entenIconVariants({ size, interactive: isInteractive }), className)}
			data-enten-theme={theme === "auto" ? undefined : theme}
			data-enten-variant={variant}
			{...a11yProps}
			{...pressHandlers}
		>
			{/* `m` components only render motion-value updates inside LazyMotion; wrapping here keeps the icon working without an app-level provider. */}
			<VariantContext.Provider value={variant}>
				<ClickStyleContext.Provider value={clickStyle ?? DEFAULT_CLICK_STYLE}>
					<LazyMotion features={domMin}>
						{/* Press squash, the reduced-motion pulse and the scenic intro's tile jolts act on all layers, about the tile centre. */}
						<m.span
							className="absolute inset-0"
							style={{
								scale: values.pressScale,
								opacity: values.pressOpacity,
								x: values.tileX,
								y: values.tileY,
								rotate: values.tileRotate,
							}}
						>
							{!transparentBg && (
								<LayerSvg>
									<g clipPath={toUrl(ids.tile)}>
										<PaperTile ids={ids} />
									</g>
								</LayerSvg>
							)}
							<PrintBackLayer ids={ids} art={art} values={values} />
							{breakLoop && <ClashBackLayer ids={ids} art={art} values={values} />}
							<KoiLayer ids={ids} art={art} values={values} />
							<PrintFrontLayer ids={ids} art={art} values={values} />
							{/* Ripples and the click slash get their own layer: they redraw every frame while they run, the blade should not. */}
							<LayerSvg>
								<g clipPath={toUrl(ids.tile)}>
									<RippleLayer ids={ids} art={art} values={values} />
									<SlashLayer values={values} />
								</g>
							</LayerSvg>
							<LayerSvg>
								<EntenIconDefs ids={ids} art={art} values={values} drawLead={getDrawLead(entranceAnimation, intro)} />
								<defs>
									<SwordDefs ids={ids} art={art} />
								</defs>
								<g clipPath={toUrl(ids.tile)}>
									<BladeLayer ids={ids} art={art} values={values} />
									<DropletLayer values={values} />
									<ZanSealLayer art={art} values={values} />
									<InkDropLayer art={art} values={values} />
								</g>
							</LayerSvg>
							{breakLoop && <ClashFrontLayer ids={ids} art={art} values={values} />}
						</m.span>
					</LazyMotion>
				</ClickStyleContext.Provider>
			</VariantContext.Provider>
		</span>
	);
});
