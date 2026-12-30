import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ChapterList from "./ChapterList.tsx";
import LoopRow from "./LoopRow.tsx";
import SleepRow from "./SleepRow.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { SPEEDS } from "../../utils/words.ts";
import { PILL, RING } from "../RoundButton.tsx";

import type { PlayerAction, WatchState } from "@/api/Player/index.ts";
import type { MotionValue } from "motion/react";
import type { ReactNode } from "react";

type PlaybackPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
	position: MotionValue<number>;
	onSeek: (toS: number) => void;
	onLoop: () => void;
	/** To the list of keys. */
	onKeys: () => void;
};

/**
 * *Playback* (F123): how it plays, whatever is in the file.
 *
 * @example
 * ```tsx
 * <PlaybackPanel state={state} act={act} position={position} onSeek={seek} onLoop={loop} onKeys={keys} />
 * ```
 */
export default function PlaybackPanel({ state, act, position, onSeek, onLoop, onKeys }: PlaybackPanelProps): ReactNode {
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
			<PanelTitle>{t("watch.frame")}</PanelTitle>
			<div className="flex gap-2">
				<button type="button" className={PILL} onClick={(): void => act({ do: "frame", forward: false })}>
					{t("watch.frame.back")}
				</button>
				<button type="button" className={PILL} onClick={(): void => act({ do: "frame", forward: true })}>
					{t("watch.frame.on")}
				</button>
			</div>
			<SleepRow episodes={seriesId !== null} />
			{chapters.length > 1 && <ChapterList chapters={chapters} position={position} onSeek={onSeek} />}
			<button type="button" onClick={onKeys} className={cn(PILL, "mt-5")}>
				{t("watch.keys.all")}
			</button>
		</>
	);
}
