import { FONTS, HEIGHTS, SIZES } from "../../utils/look.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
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

type ToggleProps = { name: string; hint?: string; on: boolean; onChange: (on: boolean) => void };

function Toggle({ name, hint, on, onChange }: ToggleProps): ReactNode {
	const id = useId();
	return (
		<div className="py-1.5">
			<button
				role="switch"
				type="button"
				aria-checked={on}
				onClick={(): void => onChange(!on)}
				aria-describedby={hint ? id : undefined}
				className={cn(RING, "flex min-h-8 w-full items-center gap-3 rounded-lg text-left")}
			>
				<span className="flex-1">{name}</span>
				<span
					aria-hidden
					className={cn("h-5.5 w-10 shrink-0 rounded-full p-0.5 transition-colors motion-reduce:transition-none", on ? "bg-white" : "bg-white/25")}
				>
					<span
						className={cn("block size-4.5 rounded-full transition-transform motion-reduce:transition-none", on ? "translate-x-4.5 bg-black" : "bg-white")}
					/>
				</span>
			</button>
			{hint && (
				<p id={id} className="mt-0.5 mb-0 pe-12 text-[12.5px] text-pretty text-white/70">
					{hint}
				</p>
			)}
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
			<Toggle name={t("watch.look.outline")} on={look.outline} onChange={(outline): void => change({ outline })} />
			<Toggle name={t("watch.look.box")} on={look.background} onChange={(background): void => change({ background })} />
			<Toggle name={t("watch.look.force")} hint={t("watch.look.force.hint")} on={look.forceStyle} onChange={(forceStyle): void => change({ forceStyle })} />
		</>
	);
}
