import { audioDevicesOptions, type PlayerAction, type WatchState } from "@/api/Player/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { saveSlice } from "@/stores/settingsStore.ts";
import { useQuery } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PanelChoices from "../PanelChoices.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { RING } from "../RoundButton.tsx";
import { useId, type ReactNode } from "react";

type SoundPanelProps = {
	state: WatchState;
	act: (action: PlayerAction) => void;
	onVolume: (percent: number) => void;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

/**
 * *Sound*: volume, speed, and where it is heard.
 *
 * @example
 * ```tsx
 * <SoundPanel state={state} act={act} onVolume={setVolume} />
 * ```
 */
export default function SoundPanel({ state, act, onVolume }: SoundPanelProps): ReactNode {
	const { volume, speed, sound } = state;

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
			<PanelTitle>{t("watch.speed")}</PanelTitle>
			<fieldset disabled={sound.untouched} className="m-0 flex gap-1 border-0 p-0 disabled:opacity-50">
				<legend className="sr-only">{t("watch.speed")}</legend>
				{SPEEDS.map((rate) => (
					<button
						key={rate}
						type="button"
						aria-pressed={speed === rate}
						onClick={(): void => act({ do: "speed", rate })}
						className={`${RING} h-9 flex-1 rounded-full tabular-nums ${speed === rate ? "bg-white font-semibold text-black" : "hover:bg-white/10"}`}
					>
						{rate}×
					</button>
				))}
			</fieldset>
			{sound.untouched && <p className="mt-3 mb-0 text-[12.5px] text-pretty text-white/70">{t("watch.sound.untouched")}</p>}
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
