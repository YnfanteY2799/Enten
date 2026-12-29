import { HEIGHTS, SIZES } from "../../utils/look.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useLook from "../../utils/useLook.ts";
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

	return (
		<>
			<PanelTitle>{t("watch.look")}</PanelTitle>
			<Slider name={t("watch.look.size")} value={look.size} range={SIZES} onChange={(size): void => change({ size })} />
			<Slider name={t("watch.look.height")} value={look.position} range={HEIGHTS} onChange={(position): void => change({ position })} />
		</>
	);
}
