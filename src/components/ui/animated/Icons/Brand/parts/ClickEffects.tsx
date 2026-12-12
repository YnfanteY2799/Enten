import { m, useTransform, type MotionValue } from "motion/react";
import type { ReactNode } from "react";
import { toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import { PALETTE } from "../art/palette.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import type { EntenIconValues, RingValues, SlashValues } from "../enten-icon-values.ts";
import { createZanSeal } from "../art/slash.ts";
import { useClickStyle, useVariant } from "./variant-context.ts";

/** Each ripple slot gets its own hand-broken dash pattern (in fractions of the circle) so ripples don't look identical. */
const RING_DASH_PATTERNS = ["0.30 0.025 0.22 0.04 0.17 0.03 0.185", "0.18 0.04 0.33 0.03 0.2 0.02 0.17", "0.26 0.03 0.15 0.05 0.27 0.02 0.2"] as const;

/** A dark ink ring with a lighter highlight ring just inside it; in the print look, a keyblock ring with wave foam. */
const RING_COLORS = { ink: { dark: PALETTE.ringInk, light: PALETTE.ringHighlight }, ukiyoe: { dark: PALETTE.keyblock, light: PALETTE.foam } } as const;
const RING_DARK_OPACITY = 0.92;
const RING_LIGHT = { opacity: 0.75, radiusInset: 0.55, width: 0.38, rotationOffset: 25 } as const;

const DROP_COLOR = PALETTE.drop;

/**
 * Circle and ellipse geometry (`r`, `cx`, `cy`, `rx`, `ry`) is animated as CSS, which needs a unit: Chromium takes a bare
 * number, WebKit (Safari, and Tauri on macOS) drops it, so the ripples, droplets and the intro's drop never showed there.
 */
function usePx(value: MotionValue<number>): MotionValue<string> {
	return useTransform(value, (number) => `${number}px`);
}

type RippleRingProps = {
	ring: RingValues;
	center: EntenArt["center"];
	dashPattern: string;
	colors: { dark: string; light: string };
};

function RippleRing({ ring, center, dashPattern, colors }: RippleRingProps): ReactNode {
	const [centerX, centerY] = center;
	const darkRadius = usePx(ring.radius);
	const lightRadius = useTransform(() => `${Math.max(1, ring.radius.get() - ring.width.get() * RING_LIGHT.radiusInset)}px`);
	const lightWidth = useTransform(ring.width, (width) => width * RING_LIGHT.width);
	const darkOpacity = useTransform(ring.opacity, (opacity) => opacity * RING_DARK_OPACITY);
	const lightOpacity = useTransform(ring.opacity, (opacity) => opacity * RING_LIGHT.opacity);
	const lightRotation = useTransform(ring.rotation, (rotation) => rotation + RING_LIGHT.rotationOffset);
	const shared = { cx: centerX, cy: centerY, pathLength: 1, strokeDasharray: dashPattern } as const;

	return (
		<>
			<m.circle {...shared} stroke={colors.dark} style={{ r: darkRadius, strokeWidth: ring.width, opacity: darkOpacity, rotate: ring.rotation }} />
			<m.circle {...shared} stroke={colors.light} style={{ r: lightRadius, strokeWidth: lightWidth, opacity: lightOpacity, rotate: lightRotation }} />
		</>
	);
}

type ClickEffectsProps = {
	ids: EntenIconIds;
	art: EntenArt;
	values: EntenIconValues;
};

/** The `lg` click's halo: a band of wash that bleeds outward past the ring (sumi on washi, indigo bokashi in the print look). */
function BleedHalo({ ids, art, values, variant }: ClickEffectsProps & { variant: "ink" | "ukiyoe" }): ReactNode {
	const radius = usePx(values.bleedRadius);
	return (
		<m.circle
			cx={art.center[0]}
			cy={art.center[1]}
			fill={toUrl(variant === "ink" ? ids.bleedInk : ids.bleedIndigo)}
			stroke="none"
			style={{ r: radius, opacity: values.bleedOpacity }}
		/>
	);
}

/** Ink ripples spreading from the centre. Hidden entirely (`display: none`) while no ripple is visible. */
export function RippleLayer({ ids, art, values }: ClickEffectsProps): ReactNode {
	const variant = useVariant();
	const clickStyle = useClickStyle();
	return (
		<m.g fill="none" strokeLinecap="round" filter={variant === "ink" ? toUrl(ids.brush) : undefined} style={{ display: values.ringsDisplay }}>
			{clickStyle === "lg" && <BleedHalo ids={ids} art={art} values={values} variant={variant} />}
			{values.rings.map((ring) => (
				<RippleRing
					key={ring.id}
					ring={ring}
					center={art.center}
					colors={RING_COLORS[variant]}
					dashPattern={RING_DASH_PATTERNS[ring.id % RING_DASH_PATTERNS.length] ?? RING_DASH_PATTERNS[0]}
				/>
			))}
		</m.g>
	);
}

/**
 * The slash's look: a sumi brush stroke with a lit core in the ink look (its edge wobble is in the geometry: a filter
 * would repaint the whole layer every frame and tears the thin ends apart); in the print look a flat keyblock stroke
 * carved with a white foam line, like a gouged line on the block.
 */
const SLASH_LOOK = {
	ink: { stroke: PALETTE.ringInk, strokeOpacity: 0.88, core: PALETTE.ringHighlight, coreOpacity: 0.7 },
	ukiyoe: { stroke: PALETTE.keyblock, strokeOpacity: 1, core: PALETTE.foam, coreOpacity: 0.95 },
} as const;

/** The `lg` slash's wet bleed: the same stroke, outlined wide and pale, so the ink looks soaked into the paper around it. */
const SLASH_WET = { width: 34, opacity: 0.24 } as const;

function SlashStroke({ slash, look }: { slash: SlashValues; look: (typeof SLASH_LOOK)[keyof typeof SLASH_LOOK] }): ReactNode {
	const wetOpacity = useTransform(slash.wet, (wet) => wet * SLASH_WET.opacity);
	return (
		<m.g style={{ opacity: slash.opacity }}>
			{useClickStyle() === "lg" && (
				<m.path d={slash.stroke} fill="none" stroke={look.stroke} strokeWidth={SLASH_WET.width} strokeLinejoin="round" style={{ opacity: wetOpacity }} />
			)}
			<m.path d={slash.stroke} fill={look.stroke} fillOpacity={look.strokeOpacity} />
			<m.path d={slash.core} fill={look.core} fillOpacity={look.coreOpacity} />
		</m.g>
	);
}

/** The click's iai slash arcs (one per click slot), behind the katana. Hidden entirely while none is drawn. */
export function SlashLayer({ values }: Pick<ClickEffectsProps, "values">): ReactNode {
	const variant = useVariant();
	return (
		<m.g style={{ display: values.slashDisplay }}>
			{values.slashes.map((slash) => (
				<SlashStroke key={slash.id} slash={slash} look={SLASH_LOOK[variant]} />
			))}
		</m.g>
	);
}

/** Where the 斬 seal flashes (the tile's lower right, clear of the disc) and its size, canvas units. */
const ZAN = { center: [818, 830] as const, size: 104 } as const;
const ZAN_SEAL = createZanSeal([ZAN.center[0], ZAN.center[1]], ZAN.size);

/** The small 斬 seal a click stamps (full drawing only: too fine to read at glyph sizes). */
export function ZanSealLayer({ art, values }: Pick<ClickEffectsProps, "art" | "values">): ReactNode {
	const display = useTransform(values.zanOpacity, (opacity) => (opacity > 0.002 ? "inline" : "none"));
	if (art.isGlyph) return null;
	return (
		<m.g style={{ display, opacity: values.zanOpacity, scale: values.zanScale, transformOrigin: `${ZAN_SEAL.center[0]}px ${ZAN_SEAL.center[1]}px` }}>
			<path d={ZAN_SEAL.outline} fill={PALETTE.seal} />
			<path d={ZAN_SEAL.glyph} fill="none" stroke={PALETTE.sealInk} strokeWidth={ZAN_SEAL.strokeWidth} strokeLinecap="square" />
		</m.g>
	);
}

function Droplet({ drop }: { drop: EntenIconValues["drops"][number] }): ReactNode {
	return <m.circle style={{ cx: usePx(drop.cx), cy: usePx(drop.cy), r: usePx(drop.radius), opacity: drop.opacity }} />;
}

/** Droplets flung out from the edge of the koi disc: vermilion; the `lg` click splatters sumi, or wave foam in the print look. */
const DROP_LOOK = {
	vermilion: { fill: DROP_COLOR, stroke: "none", strokeWidth: 0 },
	ink: { fill: PALETTE.ringInk, stroke: "none", strokeWidth: 0 },
	ukiyoe: { fill: PALETTE.foam, stroke: PALETTE.keyblock, strokeWidth: 3.5 },
} as const;

export function DropletLayer({ values }: Pick<ClickEffectsProps, "values">): ReactNode {
	const clickStyle = useClickStyle();
	const variant = useVariant();
	const look = clickStyle === "lg" ? DROP_LOOK[variant] : DROP_LOOK.vermilion;
	return (
		<m.g fill={look.fill} stroke={look.stroke} strokeWidth={look.strokeWidth} style={{ display: values.dropsDisplay }}>
			{values.drops.map((drop) => (
				<Droplet key={drop.id} drop={drop} />
			))}
		</m.g>
	);
}

/** The falling drop of the scenic intro. Invisible (opacity 0) the rest of the time. */
export function InkDropLayer({ art, values }: Pick<ClickEffectsProps, "art" | "values">): ReactNode {
	const cy = usePx(values.inkDrop.cy);
	const rx = usePx(values.inkDrop.rx);
	const ry = usePx(values.inkDrop.ry);
	return <m.ellipse cx={art.center[0]} fill={DROP_COLOR} style={{ cy, rx, ry, opacity: values.inkDrop.opacity }} />;
}
