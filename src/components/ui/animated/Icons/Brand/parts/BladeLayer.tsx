import { m } from "motion/react";
import type { ReactNode } from "react";
import { toUrl, type EntenIconIds } from "../enten-icon-svg.ts";
import SwordArt from "./SwordArt.tsx";
import { useMotionState } from "./use-motion-state.ts";
import type { EntenArt } from "../enten-icon-art.ts";
import type { EntenIconValues } from "../enten-icon-values.ts";
import { PALETTE } from "../art/palette.ts";
import { STREAK_LENGTH } from "../enten-icon-values.ts";

/** Two stacked flash lines: a wide faint glow and a narrow bright core. */
const FLASH_GLOW = { widthFactor: 2.4, opacity: 0.35 } as const;

/** The slash streak: a thin ink line that runs across the whole tile along the blade, a little past both ends. */
const STREAK = { overshoot: 0.22, inkWidth: 34, inkOpacity: 0.4, coreWidth: 16 } as const;

/** Glint ellipse size relative to the blade length. */
const GLINT_SIZE = { rx: 0.07, ry: 0.045 } as const;
const GLINT_ROTATION = 135;

type BladeLayerProps = {
	ids: EntenIconIds;
	art: EntenArt;
	values: EntenIconValues;
};

/**
 * The sword in the slot (Magatsumi, or Enten once `breakLoop` has swapped it in): drawn on pommel → tip by the draw
 * mask, with the slash flash on top and a glint travelling along the blade. In the scenic intros the sword also slides
 * in along its own axis, and a slash streak runs across the tile. While a clash runs the clash layers draw both swords,
 * so the slot is empty (the flash and streak stay: the clash uses them too).
 */
export default function BladeLayer({ ids, art, values }: BladeLayerProps): ReactNode {
	const sword = useMotionState(values.sword);
	const isClashing = useMotionState(values.clash.isActive);
	const [pommelX, pommelY] = art.pommel;
	const [tipX, tipY] = art.tip;
	const bladeLength = Math.hypot(tipX - pommelX, tipY - pommelY);
	const [streakStartX, streakStartY] = [pommelX - (tipX - pommelX) * STREAK.overshoot, pommelY - (tipY - pommelY) * STREAK.overshoot];
	const [streakEndX, streakEndY] = [tipX + (tipX - pommelX) * STREAK.overshoot, tipY + (tipY - pommelY) * STREAK.overshoot];
	const streakLine = { x1: streakStartX, y1: streakStartY, x2: streakEndX, y2: streakEndY, pathLength: 1 } as const;
	const flashLine = { x1: pommelX, y1: pommelY, x2: tipX, y2: tipY, stroke: toUrl(ids.flash), strokeLinecap: "round" } as const;

	return (
		<>
			<g mask={toUrl(ids.draw)}>
				{!isClashing && (
					<m.g style={{ x: values.slideX, y: values.slideY }}>
						<SwordArt ids={ids} art={art} kind={sword} />
					</m.g>
				)}
				<m.g style={{ opacity: values.flash, mixBlendMode: "screen" }}>
					<line {...flashLine} strokeWidth={art.flashWidth * FLASH_GLOW.widthFactor} strokeOpacity={FLASH_GLOW.opacity} />
					<line {...flashLine} strokeWidth={art.flashWidth} />
				</m.g>
			</g>
			{/* Two lines on the same run: ink shows on the paper, white shows on the dark koi. */}
			<m.g strokeLinecap="round" strokeDasharray={`${STREAK_LENGTH} 3`} style={{ strokeDashoffset: values.streakOffset, opacity: values.streakOpacity }}>
				<line {...streakLine} stroke={PALETTE.ringInk} strokeWidth={STREAK.inkWidth} strokeOpacity={STREAK.inkOpacity} />
				<line {...streakLine} stroke={PALETTE.steelLight} strokeWidth={STREAK.coreWidth} />
			</m.g>
			<m.g style={{ x: values.slideX, y: values.slideY }}>
				<g clipPath={toUrl(ids.blade)}>
					<m.g style={{ x: values.glintX, y: values.glintY, scale: values.glintScale, rotate: GLINT_ROTATION, opacity: values.glintOpacity }}>
						<ellipse rx={bladeLength * GLINT_SIZE.rx} ry={bladeLength * GLINT_SIZE.ry} fill={toUrl(ids.glint)} />
					</m.g>
				</g>
			</m.g>
		</>
	);
}
