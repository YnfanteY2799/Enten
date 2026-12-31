import { useId, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

type PanelSliderProps = {
	name: string;
	/** Percent, unless `text` says it. */
	value: number;
	range: { min: number; max: number; step: number };
	text?: (value: number) => string;
	onChange: (value: number) => void;
};

/**
 * A percentage or another number in a panel over the video, as wide as the panel.
 *
 * @example
 * ```tsx
 * <PanelSlider name="Size" value={100} range={{ min: 50, max: 250, step: 10 }} onChange={setSize} />
 * ```
 */
export default function PanelSlider({ name, value, range, text, onChange }: PanelSliderProps): ReactNode {
	const id = useId();
	const said = text ? text(value) : `${String(value)}%`;
	return (
		<div className="py-1.5">
			<div className="flex items-baseline justify-between">
				<label htmlFor={id}>{name}</label>
				<span className="font-mono text-[12.5px] tabular-nums">{said}</span>
			</div>
			<input
				id={id}
				type="range"
				{...range}
				value={value}
				aria-valuetext={said}
				onChange={(event): void => onChange(Number(event.target.value))}
				className={`${RING} mt-1.5 w-full cursor-pointer rounded-full accent-white`}
			/>
		</div>
	);
}
