import { audioDevicesOptions, type Dialogue, type PlayerAction, type WatchState } from "@/api/Player/index.ts";
import { DIALOGUE } from "../../utils/words.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { saveSlice } from "@/stores/settingsStore.ts";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import DelayRow from "./DelayRow.tsx";
import PanelChoices from "../PanelChoices.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { RING } from "../RoundButton.tsx";
import { useId, type ReactNode } from "react";

type SoundPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
	onVolume: (percent: number) => void;
	onDialogue: (level: Dialogue) => void;
};

/** Around 100 it stays at 100: that is where the sound is as in the file. */
function near(percent: number): number {
	return Math.abs(percent - 100) <= 3 ? 100 : percent;
}

/**
 * *Sound*: volume, whether it comes with the picture, and where it is heard.
 *
 * @example
 * ```tsx
 * <SoundPanel state={state} act={act} onVolume={setVolume} onDialogue={setDialogue} />
 * ```
 */
export default function SoundPanel({ state, act, onVolume, onDialogue }: SoundPanelProps): ReactNode {
	const { volume, sound } = state;

	// Hooks
	const t = useT();
	const id = useId();
	const { data: devices = [] } = useQuery({ ...audioDevicesOptions, enabled: isTauriRuntime() });

	return (
		<>
			<div className="flex items-baseline justify-between">
				<label htmlFor={id} className="text-[12.5px] font-semibold text-white/70">
					{t("watch.volume")}
				</label>
				<span className={cn("font-mono tabular-nums", volume > 100 && "font-semibold text-amber-300")}>{Math.round(volume)}%</span>
			</div>
			<input
				id={id}
				min={0}
				type="range"
				value={volume}
				max={state.loudest}
				disabled={sound.untouched}
				aria-valuetext={`${String(Math.round(volume))}%`}
				onChange={(event): void => onVolume(near(Number(event.target.value)))}
				className={cn(
					RING,
					"mt-2 w-full cursor-pointer rounded-full disabled:cursor-default disabled:opacity-50",
					volume > 100 ? "accent-amber-300" : "accent-white",
				)}
			/>
			{state.loudest > 100 && (
				<div aria-hidden className="relative mx-2 h-4 text-[11px] text-white/60 tabular-nums">
					{/* The thumb is 16 px wide, so the track begins and ends 8 px inside. */}
					<span className="absolute -translate-x-1/2" style={{ left: `${String((100 / state.loudest) * 100)}%` }}>
						100
					</span>
				</div>
			)}
			{volume > 100 && <p className="mt-1 mb-0 text-[12.5px] text-pretty text-amber-200/90">{t("watch.volume.boost")}</p>}
			{sound.untouched && <p className="mt-3 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.sound.untouched")}</p>}
			<PanelTitle>{t("watch.dialogue")}</PanelTitle>
			<fieldset disabled={sound.untouched} className="m-0 grid grid-cols-3 gap-1 border-0 p-0 disabled:opacity-50">
				<legend className="sr-only">{t("watch.dialogue")}</legend>
				{DIALOGUE.map((level) => (
					<button
						key={level}
						type="button"
						aria-pressed={sound.dialogue === level}
						onClick={(): void => onDialogue(level)}
						className={cn(RING, "h-9 rounded-full", sound.dialogue === level ? "bg-white font-semibold text-black" : "hover:bg-white/10")}
					>
						{t(`watch.dialogue.${level}`)}
					</button>
				))}
			</fieldset>
			<p className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.dialogue.hint")}</p>
			<DelayRow of="audio" stepMs={50} ms={state.delays.audio} kept={state.seriesId === null ? "video" : "series"} act={act} />
			<PanelTitle>{t("watch.device")}</PanelTitle>
			<PanelChoices
				value={sound.device}
				label={t("watch.device")}
				options={[{ value: "", label: t("watch.device.usual") }, ...devices.map((device) => ({ value: device.id, label: device.name }))]}
				onChange={(device): void => {
					act({ do: "device", id: device });
					saveSlice("player", { audioDevice: device });
				}}
			/>
		</>
	);
}
