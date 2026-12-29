import { CheckIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { RING } from "./RoundButton.tsx";

import type { ReactNode } from "react";

type PanelChoicesProps<T extends string | number> = {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (value: T) => void;
	disabled?: boolean;
};

/**
 * One of several, as a list with a tick.
 *
 * @example
 * ```tsx
 * <PanelChoices label="Subtitles" value={2} options={[{ value: 2, label: "English" }]} onChange={pick} />
 * ```
 */
export default function PanelChoices<T extends string | number>({ label, value, options, onChange, disabled }: PanelChoicesProps<T>): ReactNode {
	return (
		<fieldset disabled={disabled} className="m-0 min-w-0 border-0 p-0 disabled:opacity-50">
			<legend className="sr-only">{label}</legend>
			{options.map((option) => {
				const on = option.value === value;
				return (
					<button
						type="button"
						aria-pressed={on}
						key={option.value}
						onClick={(): void => onChange(option.value)}
						className={cn(RING, "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-white/10", on && "bg-white/10 font-medium")}
					>
						<span className="grid size-4 shrink-0 place-items-center">{on && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}</span>
						<span className="min-w-0 break-words">{option.label}</span>
					</button>
				);
			})}
		</fieldset>
	);
}
