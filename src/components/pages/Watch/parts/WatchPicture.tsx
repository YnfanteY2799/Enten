import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import WatchProblem from "./WatchProblem.tsx";
import { FACES } from "../utils/words.ts";
import WatchWait from "./WatchWait.tsx";
import PipView from "./PipView.tsx";

import type { ReactNode } from "react";
import type { Watch } from "../utils/useWatch.ts";
import type { Hold } from "../utils/useHold.ts";

type WatchPictureProps = {
	watch: Watch;
	hold: Hold;
	title: string;
	/** There is something to play. */
	wanted: boolean;
	pip: boolean;
	shown: boolean;
	onBack: () => void;
	onClose: () => void;
	onLetGo: () => void;
	onToggle: () => void;
	onJump: (by: number) => void;
	/** Out of picture in picture. */
	onWhole: () => void;
	onFullscreen: () => void;
};

/**
 * Where the video is: what the pointer does over it, the little view of picture in picture, or why there is no video.
 *
 * @example
 * ```tsx
 * <WatchPicture watch={watch} hold={hold} title={title} wanted pip={pip} shown={shown} onBack={back} onClose={close} … />
 * ```
 */
export default function WatchPicture(props: WatchPictureProps): ReactNode {
	// Props
	const { watch, hold, title, wanted, pip, shown, onBack, onClose, onLetGo, onToggle, onJump, onWhole, onFullscreen } = props;
	const { state, problem, position, waits, again } = watch;

	// Hooks
	const t = useT();

	return (
		<>
			{state && pip && (
				<PipView
					title={title}
					shown={shown}
					onJump={onJump}
					onClose={onClose}
					position={position}
					onToggle={onToggle}
					paused={state.paused}
					durationS={state.durationS}
					onWhole={onWhole}
				/>
			)}
			{state && !pip && (
				// biome-ignore lint/a11y/noStaticElementInteractions: Space and F do the same everywhere on the page.
				<div
					data-watch-picture
					className="absolute inset-0"
					onPointerLeave={hold.release}
					onPointerCancel={hold.release}
					onDoubleClick={onFullscreen}
					onPointerDown={({ button }): void => (button === 0 ? hold.press() : undefined)}
					onPointerUp={({ button }): void => (button === 0 ? onLetGo() : undefined)}
				/>
			)}
			{!state && !problem && (
				<div className="absolute inset-0 grid place-items-center text-[14px] text-white/75">
					{wanted ? <WatchWait waits={waits} /> : <KaomojiEmpty kind="watch" faces={FACES} line={t("watch.nothing")} />}
				</div>
			)}
			{problem && <WatchProblem line={problem} onAgain={again} onBack={onBack} />}
		</>
	);
}
