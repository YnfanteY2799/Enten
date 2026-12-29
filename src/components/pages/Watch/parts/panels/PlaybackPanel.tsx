import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ChapterList from "./ChapterList.tsx";
import LoopRow from "./LoopRow.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { SPEEDS } from "../../utils/words.ts";
import { RING } from "../RoundButton.tsx";

import type { PlayerAction, WatchState } from "@/api/Player/index.ts";
import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";

type PlaybackPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
	position: MotionValue<number>;
	onSeek: (toS: number) => void;
	onLoop: () => void;
};

/**
 * *Playback* (F123): how it plays, whatever is in the file.
 *
 * @example
 * ```tsx
 * <PlaybackPanel state={state} act={act} position={position} onSeek={seek} onLoop={loop} />
 * ```
 */
export default function PlaybackPanel({ state, act, position, onSeek, onLoop }: PlaybackPanelProps): ReactNode {
	const { speed, sound, seriesId, chapters } = state;

	// Hooks
	const t = useT();

	return (
		<>
			<PanelTitle>{t("watch.speed")}</PanelTitle>
			<fieldset disabled={sound.untouched} className="m-0 grid grid-cols-4 gap-1 border-0 p-0 disabled:opacity-50">
				<legend className="sr-only">{t("watch.speed")}</legend>
				{SPEEDS.map((rate) => (
					<button
						key={rate}
						type="button"
						aria-pressed={speed === rate}
						onClick={(): void => act({ do: "speed", rate })}
						className={`${RING} h-9 rounded-full tabular-nums ${speed === rate ? "bg-white font-semibold text-black" : "hover:bg-white/10"}`}
					>
						{rate}×
					</button>
				))}
			</fieldset>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">
				{t(sound.untouched ? "watch.speed.untouched" : seriesId === null ? "watch.speed.video" : "watch.speed.series")}
			</p>
			<LoopRow loop={state.loop} onNext={onLoop} />
			{chapters.length > 1 && <ChapterList chapters={chapters} position={position} onSeek={onSeek} />}
		</>
	);
}
