import WatchControls, { type PanelId } from "./WatchControls.tsx";
import { m, useReducedMotion, type MotionValue } from "motion/react";
import WatchTop from "./WatchTop.tsx";

import type { ReactNode } from "react";
import type { Watch } from "../utils/useWatch.ts";
import type { WhatPlays } from "../utils/useWhatPlays.ts";
import type { Part } from "../utils/useCapture.ts";

type WatchBarsProps = {
	watch: Watch;
	plays: WhatPlays;
	/** The position as it is drawn. */
	position: MotionValue<number>;
	/** The part that is marked for a clip. */
	part: Part;
	panel: PanelId | null;
	pip: boolean;
	shown: boolean;
	fullscreen: boolean;
	onBack: () => void;
	onToggle: () => void;
	onJump: (by: number) => void;
	/** `null`: there is no next one here. */
	onNext: (() => void) | null;
	onMini: () => void;
	onPip: () => void;
	onFullscreen: () => void;
	/** Opens a panel, or closes the one that is open. */
	onPanel: (id: PanelId) => void;
	onFavorite: (on: boolean) => void;
};

/**
 * What lies over the video while someone is there: the title above, the controls below. Before the video is there, only the title.
 *
 * @example
 * ```tsx
 * <WatchBars watch={watch} plays={plays} position={drawn} part={part} panel={panel} pip={pip} shown={shown} fullscreen={fullscreen} … />
 * ```
 */
export default function WatchBars(props: WatchBarsProps): ReactNode {
	// Props
	const { watch, plays, position, part, panel, pip, shown, fullscreen, onBack, onToggle, onJump, onNext, onMini, onPip, onFullscreen, onPanel, onFavorite } =
		props;
	const { state, seek } = watch;
	const { detail, title, subtitle, cover, shielded } = plays;

	// Hooks
	const reduce = Boolean(useReducedMotion());

	return (
		<m.div
			initial={false}
			hidden={pip}
			inert={!shown || pip}
			data-watch-controls
			// Hidden all the way: nothing of it is drawn while the video plays alone.
			animate={shown ? { opacity: 1, visibility: "visible" } : { opacity: 0, transitionEnd: { visibility: "hidden" } }}
			transition={{ duration: reduce ? 0 : 0.2 }}
			className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between *:pointer-events-auto"
		>
			<div className="bg-linear-to-b from-black/80 to-transparent">
				<WatchTop
					title={title}
					cover={cover}
					onBack={onBack}
					subtitle={subtitle}
					arriving={state?.arriving ?? null}
					onArriving={(): void => onPanel("info")}
					favorite={state?.seriesId ? (detail?.favorite ?? false) : null}
					onSafety={(): void => onPanel("safety")}
					onFavorite={onFavorite}
				/>
			</div>
			{state && (
				<div className="bg-linear-to-t from-black/90 via-black/60 to-transparent">
					<WatchControls
						state={state}
						panel={panel}
						onJump={onJump}
						onSeek={seek}
						part={part}
						shielded={shielded}
						onToggle={onToggle}
						position={position}
						fullscreen={fullscreen}
						onNext={onNext}
						onMini={onMini}
						onPip={onPip}
						onFullscreen={onFullscreen}
						onPanel={onPanel}
					/>
				</div>
			)}
		</m.div>
	);
}
