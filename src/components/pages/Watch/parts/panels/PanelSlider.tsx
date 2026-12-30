import { useId, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

type PanelSliderProps = {
	name: string;
	/** Percent. */
	value: number;
	range: { min: number; max: number; step: number };
	onChange: (value: number) => void;
};

/**
 * A percentage in a panel over the video, as wide as the panel.
 *
 * @example
 * ```tsx
 * <PanelSlider name="Size" value={100} range={{ min: 50, max: 250, step: 10 }} onChange={setSize} />
 * ```
 */
export default function PanelSlider({ name, value, range, onChange }: PanelSliderProps): ReactNode {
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
