import SeasonalLayer from "../../animated/backgrounds/seasonal/index.tsx";
import { EXPANDED_WIDTH } from "../utils/collapse.ts";
import { EASE_OUT } from "../utils/motion.ts";
import { m } from "motion/react";

import type { Hemisphere, SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { ReactNode } from "react";

type SidebarSceneProps = { season: SceneTheme | null; ready: boolean; reduce: boolean; date?: Date; hemisphere: Hemisphere; hour?: number | null };

/** Seasonal canvas backdrop; fades in once the entrance is done (or disabled) and a scene is active. */
export default function SidebarScene({ season, ready, reduce, date, hemisphere, hour }: SidebarSceneProps): ReactNode {
	return !season || !ready ? null : (
		<m.div
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			style={{ width: EXPANDED_WIDTH }}
			transition={{ duration: reduce ? 0.16 : 0.4, ease: EASE_OUT }}
			className="pointer-events-none absolute inset-y-0 left-0 z-1 overflow-hidden"
		>
			<SeasonalLayer className="block h-full w-full" hemisphere={hemisphere} reducedMotion={reduce} id={season.id} date={date} hour={hour} enabled />
		</m.div>
	);
}
