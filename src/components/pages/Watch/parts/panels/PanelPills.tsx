import { cn } from "@/utils/functions/helpers.ts";
import { RING } from "../RoundButton.tsx";

import type { ReactNode } from "react";

type PanelPillsProps<T extends string> = {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
};

/**
 * One of a few short words, side by side in a panel over the video.
 *
 * @example
 * ```tsx
 * <PanelPills label="Shape" value="file" options={[{ value: "file", label: "As in the file" }]} onChange={setShape} />
 * ```
 */
export default function PanelPills<T extends string>({ label, value, options, onChange }: PanelPillsProps<T>): ReactNode {
	return (
		<fieldset className="m-0 flex min-w-0 gap-1 border-0 p-0">
			<legend className="sr-only">{label}</legend>
			{options.map((option) => (
				<button
					type="button"
					key={option.value}
					aria-pressed={option.value === value}
					onClick={(): void => onChange(option.value)}
					className={cn(
						RING,
						"h-9 flex-1 rounded-full px-1.5 whitespace-nowrap",
						option.value === value ? "bg-white font-semibold text-black" : "hover:bg-white/10",
					)}
				>
					{option.label}
				</button>
			))}
		</fieldset>
	);
}
