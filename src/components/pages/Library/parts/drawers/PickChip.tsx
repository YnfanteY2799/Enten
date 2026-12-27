import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type PickState = boolean | null;

type PickChipProps = {
	name: string;
	/** What it would leave. */
	count: number;
	/** The largest count beside it: the line at its foot is measured by that. */
	most: number;
	state: PickState;
	onPress: () => void;
};

/** What a choice says to screen readers: its name, what it would leave, and whether it is on. */
export function pickLabel(state: PickState): string {
	return state === null ? "library.pick.any" : state ? "library.pick.with" : "library.pick.without";
}

/**
 * A choice of a drawer. A press is *with*, a second one *without*, a third one takes it away.
 *
 * @example
 * ```tsx
 * <PickChip name="Drama" count={12} most={20} state={null} onPress={press} />
 * ```
 */
export default function PickChip({ name, count, most, state, onPress }: PickChipProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			data-pick={state === null ? "any" : state ? "with" : "without"}
			onClick={onPress}
			aria-pressed={state !== null}
			aria-label={t(pickLabel(state), { name, count })}
			className={cn(
				FOCUS_RING,
				"relative isolate h-9 max-w-full overflow-hidden rounded-[5px] border px-3.25 text-[14px] font-medium transition-colors",
				state === null && "border-border hover:border-foreground",
				state === null && count === 0 && "text-muted-foreground",
				state === true && "border-primary bg-primary font-bold text-primary-foreground",
				state === false && "border-primary text-primary line-through decoration-2",
			)}
		>
			{state === null && (
				<span aria-hidden className="lib-dither absolute inset-x-0 bottom-0 -z-10 h-1 origin-left" style={{ width: `${(count / Math.max(1, most)) * 100}%` }} />
			)}
			<span className="flex items-baseline gap-1.75">
				<span className="truncate">{name}</span>
				<span className={cn("text-[12px] tabular-nums", state === null && "text-muted-foreground")}>{count}</span>
			</span>
		</button>
	);
}
