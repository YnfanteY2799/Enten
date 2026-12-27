import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type AtLeastProps = {
	/** From low to high, evenly apart. */
	steps: ReadonlyArray<number>;
	/** The scores of the shelf with the other filters on. */
	scores: ReadonlyArray<number>;
	/** 0: off. */
	value: number;
	onChange: (value: number) => void;
};

/** How tall a bar can be. */
const HIGH = 66;

/**
 * A chart of scores to press: the bar and everything over it. The one that is on takes it off.
 *
 * @example
 * ```tsx
 * <AtLeast steps={[1, 2, 3]} scores={[3, 3, 1]} value={0} onChange={(yours) => onChange({ yours })} />
 * ```
 */
export default function AtLeast({ steps, scores, value, onChange }: AtLeastProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const counts = steps.map((from, index) => scores.filter((score) => score >= from && score < (steps[index + 1] ?? Number.POSITIVE_INFINITY)).length);
	const most = Math.max(1, ...counts);

	return (
		<div className="flex gap-1">
			{steps.map((step, index) => {
				const on = value > 0 && step >= value;
				return (
					<button
						key={step}
						type="button"
						aria-pressed={step === value}
						onClick={(): void => onChange(step === value ? 0 : step)}
						aria-label={t("library.least.label", { n: step, count: scores.filter((score) => score >= step).length })}
						className={cn(
							FOCUS_RING,
							"group/bar flex h-25 min-w-0 flex-1 flex-col justify-end gap-1.5 text-[13px] tabular-nums",
							step === value ? "font-bold text-primary" : "text-muted-foreground hover:text-foreground",
						)}
					>
						<span
							aria-hidden
							style={{ height: 6 + ((counts[index] ?? 0) / most) * HIGH }}
							className={cn("block w-full", on ? "bg-primary" : "lib-dither opacity-55 transition-opacity group-hover/bar:opacity-100")}
						/>
						{step}
					</button>
				);
			})}
		</div>
	);
}
