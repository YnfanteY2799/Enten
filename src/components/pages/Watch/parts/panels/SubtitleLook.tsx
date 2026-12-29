import { FONTS, HEIGHTS, SIZES } from "../../utils/look.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useLook from "../../utils/useLook.ts";
import PanelSwitch from "./PanelSwitch.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import { useId, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

import type { PlayerAction } from "@/api/Player/index.ts";

type SliderProps = {
	name: string;
	value: number;
	range: { min: number; max: number; step: number };
	onChange: (value: number) => void;
};

function Slider({ name, value, range, onChange }: SliderProps): ReactNode {
	const id = useId();
	return (
		<div className="py-1.5">
			<div className="flex items-baseline justify-between">
				<label htmlFor={id}>{name}</label>
				<span className="font-mono text-[12.5px] tabular-nums">{value}%</span>
			</div>
			<input
				id={id}
				type="range"
				{...range}
				value={value}
				aria-valuetext={`${String(value)}%`}
				onChange={(event): void => onChange(Number(event.target.value))}
				className={`${RING} mt-1.5 w-full cursor-pointer rounded-full accent-white`}
			/>
		</div>
	);
}

/**
 * *Look* of the subtitles (F44), seen on the video while it changes. It counts for everything that is watched.
 *
 * @example
 * ```tsx
 * <SubtitleLook act={act} />
 * ```
 */
export default function SubtitleLook({ act }: { act: (action: PlayerAction) => void }): ReactNode {
	// Hooks
	const t = useT();
	const { look, change } = useLook(act);

	// Constants
	const fonts = [...new Set([...FONTS, look.font])];

	return (
		<>
			<PanelTitle>{t("watch.look")}</PanelTitle>
			<Slider name={t("watch.look.size")} value={look.size} range={SIZES} onChange={(size): void => change({ size })} />
			<Slider name={t("watch.look.height")} value={look.position} range={HEIGHTS} onChange={(position): void => change({ position })} />
			<label className="flex items-center gap-3 py-1.5">
				<span className="flex-1">{t("watch.look.font")}</span>
				<select
					value={look.font}
					onChange={(event): void => change({ font: event.target.value })}
					className={`${RING} h-9 max-w-44 cursor-pointer rounded-lg border border-white/20 bg-neutral-900 px-2.5 text-white`}
				>
					{fonts.map((font) => (
						<option key={font} value={font}>
							{font || t("watch.look.font.usual")}
						</option>
					))}
				</select>
			</label>
			<PanelSwitch label={t("watch.look.outline")} checked={look.outline} onChange={(outline): void => change({ outline })} />
			<PanelSwitch label={t("watch.look.box")} checked={look.background} onChange={(background): void => change({ background })} />
			<PanelSwitch
				label={t("watch.look.force")}
				hint={t("watch.look.force.hint")}
				checked={look.forceStyle}
				onChange={(forceStyle): void => change({ forceStyle })}
			/>
		</>
	);
}
