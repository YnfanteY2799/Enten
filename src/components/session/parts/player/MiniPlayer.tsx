import useCorner, { MINI } from "../../utils/useCorner.ts";
import { usePlayerStore, watchRoute, type Playing } from "@/stores/playerStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { createPortal } from "react-dom";
import MiniVideo from "./MiniVideo.tsx";
import { m } from "motion/react";

import type { ReactNode } from "react";

function MiniFrame({ playing }: { playing: Playing }): ReactNode {
	// Hooks
	const t = useT();
	const { x, y, bounds, move, drop } = useCorner();

	// Constants
	const { gap, width, height, radius } = MINI;

	return createPortal(
		<m.section
			drag
			data-watch-mini
			data-mode="anime"
			dragElastic={0}
			onDragEnd={drop}
			dragMomentum={false}
			aria-label={t("watch.mini")}
			dragConstraints={{ left: gap, top: gap, right: bounds.x, bottom: bounds.y }}
			style={{ x, y, width, height, borderRadius: radius }}
			className="dark fixed top-0 left-0 z-45 overflow-hidden text-white shadow-2xl ring-1 ring-white/10 select-none"
		>
			<MiniVideo key={"path" in playing ? playing.path : watchRoute(playing)} playing={playing} onMove={move} />
		</m.section>,
		document.body,
	);
}

/**
 * The mini-player (F165): a video goes on in a corner of the window while the rest of Enten is used.
 *
 * It is the same video, never a second one: only the place it is drawn in changes.
 *
 * @example
 * ```tsx
 * <MiniPlayer />
 * ```
 */
export default function MiniPlayer(): ReactNode {
	// Hooks
	const mini = usePlayerStore((store) => store.mini);

	return mini && <MiniFrame playing={mini} />;
}
