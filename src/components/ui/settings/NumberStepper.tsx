import Button from "@/components/ui/animated/form/button/index.tsx";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import { FIELD_CLASS } from "@/utils/consts/classes.ts";

export type NumberStepperProps = {
	min: number;
	max: number;
	step: number;
	value: number;
	/** Short unit shown in the field, after the number ("GB", "%"). */
	unit?: string;
	ariaLabel: string;
	disabled?: boolean;
	onChange: (value: number) => void;
};

/** Clamp into `[min, max]` and snap to the `step` grid anchored at `min`, trimming float noise (0.1 + 0.2). */
function snap(raw: number, min: number, max: number, step: number): number {
	const stepped = min + Math.round((raw - min) / step) * step;
	return Number(Math.min(max, Math.max(min, stepped)).toFixed(4));
}

/**
 * − / + around a typed value. Typing commits on blur or Enter; the buttons commit at once.
 *
 * @example
 * ```tsx
 * <NumberStepper ariaLabel="Always keep free" unit="GB" min={5} max={500} step={5} value={15} onChange={setReserve} />
 * ```
 */
export default function NumberStepper({ value, onChange, min, max, step, ariaLabel, unit, disabled = false }: NumberStepperProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Functions
	function commit(raw: number): void {
		const next = snap(raw, min, max, step);
		if (next !== value) onChange(next);
	}

	function commitDraft(): void {
		const parsed = Number(draft);
		if (draft !== null && draft.trim() !== "" && Number.isFinite(parsed)) commit(parsed);
		setDraft(null);
	}

	return (
		<div className="flex items-center gap-1.5">
			<Button
				type="button"
				size="icon-sm"
				variant="outline"
				className="rounded-full"
				aria-label={`${ariaLabel} −`}
				disabled={disabled || value <= min}
				onClick={(): void => commit(value - step)}
			>
				<MinusIcon weight="bold" className="size-3.5" aria-hidden />
			</Button>
			{/* The unit stands inside the field, so a column of steppers lines up whether they have one or not. */}
			<span className="relative">
				<input
					type="text"
					inputMode="decimal"
					disabled={disabled}
					onBlur={commitDraft}
					aria-label={ariaLabel}
					value={draft ?? String(value)}
					onChange={(event): void => setDraft(event.target.value)}
					className={cn(FIELD_CLASS, "w-20 px-2 text-center tabular-nums", unit && (unit.length > 3 ? "w-26 pe-12" : "pe-8"))}
					onKeyDown={(event): void => {
						if (event.key === "Enter") event.currentTarget.blur();
					}}
				/>
				{unit && <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-[11.5px] text-muted-foreground">{unit}</span>}
			</span>
			<Button
				type="button"
				variant="outline"
				size="icon-sm"
				className="rounded-full"
				aria-label={`${ariaLabel} +`}
				disabled={disabled || value >= max}
				onClick={(): void => commit(value + step)}
			>
				<PlusIcon weight="bold" className="size-3.5" aria-hidden />
			</Button>
		</div>
	);
}
