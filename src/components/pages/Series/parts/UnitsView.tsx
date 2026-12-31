import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import useUnitFlow from "../utils/useUnitFlow.ts";
import EpisodeGrid from "./EpisodeGrid.tsx";
import SmoothHeight from "./SmoothHeight.tsx";
import UnitNumbers from "./UnitNumbers.tsx";
import { useRef, type ReactNode } from "react";
import UnitRows from "./UnitRows.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile, Unit } from "@/api/Library/index.ts";
import type { FreshMap } from "../utils/unitFresh.ts";
import type { UnitView } from "../utils/useUnitPages.ts";

type UnitsViewProps = {
	page: SeriesPageModel;
	units: ReadonlyArray<Unit>;
	view: UnitView;
	/** The page that shows. Zero-based. */
	at: number;
	/** Which way the page was turned: 1 on, -1 back, 0 not at all. */
	way: number;
	label: string;
	/** When each was last news, while that is their order. */
	fresh?: FreshMap | null;
	onShare: (file: LibraryFile) => void;
};

const VIEWS = { cards: EpisodeGrid, list: UnitRows, numbers: UnitNumbers };

/** The page that goes leaves to where it lies among the others, and the next one comes from the other side. */
const TURN: Variants = {
	from: (way: number) => ({ opacity: 0, x: way * 32 }),
	here: { opacity: 1, x: 0, transition: { duration: 0.36, ease: MOTION_EASE_SMOOTH } },
	gone: (way: number) => ({ opacity: 0, x: way * -32, transition: { duration: 0.18 } }),
};

/**
 * A page of episodes or chapters as cards, as a list or as numbers. Each one glides to its new place when the view, the order or the filter changes.
 *
 * @example
 * ```tsx
 * <UnitsView page={page} units={shown} view="numbers" at={0} way={0} label="Episodes" onShare={setSharing} />
 * ```
 */
export default function UnitsView({ page, units, view, at, way, label, fresh, onShare }: UnitsViewProps): ReactNode {
	// Refs
	const boxRef = useRef<HTMLDivElement>(null);

	// Constants
	const View = VIEWS[view];
	const stage = `${view}-${String(at)}`;
	const token = `${view} ${units.map(({ id }) => id).join()}`;

	// Hooks
	const slide = useReducedMotion() ? 0 : way;
	useUnitFlow(boxRef, stage, token);

	return (
		<SmoothHeight token={token}>
			<div ref={boxRef} className="relative">
				<AnimatePresence mode="popLayout" custom={slide}>
					<m.div key={stage} data-stage={stage} custom={slide} variants={TURN} initial="from" animate="here" exit="gone">
						<View page={page} units={units} label={label} fresh={fresh} onShare={onShare} />
					</m.div>
				</AnimatePresence>
			</div>
		</SmoothHeight>
	);
}
