import { audioDevicesOptions, type PlayerAction, type WatchState } from "@/api/Player/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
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
};

/**
 * *Sound*: volume, whether it comes with the picture, and where it is heard.
 *
 * @example
 * ```tsx
 * <SoundPanel state={state} act={act} onVolume={setVolume} />
 * ```
 */
export default function SoundPanel({ state, act, onVolume }: SoundPanelProps): ReactNode {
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
				<span className="font-mono tabular-nums">{Math.round(volume)}%</span>
			</div>
			<input
				id={id}
				min={0}
				max={100}
				type="range"
				value={volume}
				disabled={sound.untouched}
				onChange={(event): void => onVolume(Number(event.target.value))}
				className={`${RING} mt-2 w-full cursor-pointer rounded-full accent-white disabled:cursor-default disabled:opacity-50`}
			/>
			{sound.untouched && <p className="mt-3 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.sound.untouched")}</p>}
			<DelayRow of="audio" stepMs={50} ms={state.delays.audio} act={act} />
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
