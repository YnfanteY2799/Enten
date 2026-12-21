import { AnimatePresence, m, useReducedMotion, useTransform } from "motion/react";
import { useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { EASE_OUT_STRONG } from "../utils/motion.ts";
import { CRESTS } from "../utils/crests.ts";
import CrestMote from "./CrestMote.tsx";
import CrestArt from "./CrestArt.tsx";

import type { SceneId } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { Crest } from "../utils/crests.ts";
import type { CSSProperties, ReactNode } from "react";

type PillCrestProps = {
	scene: SceneId;
	/** The row the pill is on. A new row plays the crest's arrival again. */
	rowId: string;
};

/** The pill takes 0.3s to glide over; the crest settles in as it lands. */
const LANDING = 0.16;
const ARRIVE = { duration: 0.45, ease: EASE_OUT_STRONG, delay: LANDING } as const;
const LEAVE = { duration: 0.12, ease: EASE_OUT_STRONG } as const;
const QUICK = { duration: 0.12 } as const;

/**
 * Light and dark inks go in as `--l*` / `--d*`, and the class picks one into `--k*`. Inline `--k*` would beat the `dark:` class.
 * Trap: the box is a size container, so the art and motes scale with the row (40px, 36px dense, 32px child rows).
 * It rises 0.5rem above the pill, so the art stands a fifth taller than the row and pokes out of the top. Only the
 * bottom-right corner follows the pill's rounding; the top is open. Row text sits mid-row, so the part over the row above meets none.
 */
const BOX =
	"pointer-events-none absolute -top-2 bottom-px overflow-hidden rounded-br-[inherit] [container-type:size] mask-[linear-gradient(90deg,transparent,#000_1.25rem)] [--k1:var(--l1)] [--k2:var(--l2)] [--k3:var(--l3)] [--k4:var(--l4)] dark:[--k1:var(--d1)] dark:[--k2:var(--d2)] dark:[--k3:var(--d3)] dark:[--k4:var(--d4)]";

/**
 * Kept 1px inside the pill's right and bottom edges so its outline stays drawn. Starts after the row's text and stops short of the chevron or an inline badge. `SidebarMarker` measures both
 * (`--crest-text`, `--crest-end`); `100%` is the pill's live width, so the crest also gives way while the pill glides.
 */
const PLACE: CSSProperties = {
	right: "calc(var(--crest-end, 0px) + 1px)",
	width: "clamp(0px, calc(100% - var(--crest-text, 100%) - var(--crest-end, 0px) - 0.75rem), 6.5rem)",
};

function inks(crest: Crest): CSSProperties {
	const vars: Record<string, string> = {};
	for (const [i, ink] of crest.light.entries()) vars[`--l${String(i + 1)}`] = ink;
	for (const [i, ink] of crest.dark.entries()) vars[`--d${String(i + 1)}`] = ink;
	return vars as CSSProperties;
}

/**
 * The active pill's crest: a small piece of the sidebar scene (a sprig of blossom, a turning record, a torii over
 * water) at the pill's right end, with one or two things that keep moving. It arrives with the pill on each new row
 * and is gone on the rail, where the tile has no room for it.
 *
 * Trap: under reduced motion only the still art shows, with no loops and no glide in.
 *
 * @example
 * ```tsx
 * <PillCrest scene="sakura" rowId="library" />
 * ```
 */
export default function PillCrest({ scene, rowId }: PillCrestProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const { collapsed, progress } = useCollapseMotion();
	const shown = useTransform(progress, [0.7, 1], [0, 1]);

	// Constants
	const crest = CRESTS[scene];

	return (
		<m.span aria-hidden className={BOX} style={{ ...PLACE, ...inks(crest), opacity: shown }}>
			<AnimatePresence>
				{!collapsed && (
					<m.span
						key={`${scene}:${rowId}`}
						className="absolute inset-0"
						initial={reduce ? { opacity: 0 } : { opacity: 0, transform: "translateX(8px)" }}
						animate={reduce ? { opacity: 1 } : { opacity: 1, transform: "translateX(0px)" }}
						exit={{ opacity: 0, transition: LEAVE }}
						transition={reduce ? QUICK : ARRIVE}
					>
						<CrestArt art={crest.art} reduce={reduce} />
						{!reduce && crest.motes.map((mote, i) => <CrestMote key={`${mote.glyph}-${String(i)}`} mote={mote} landing={LANDING + 0.3} />)}
					</m.span>
				)}
			</AnimatePresence>
		</m.span>
	);
}
