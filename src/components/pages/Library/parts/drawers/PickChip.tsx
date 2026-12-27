import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

export type PickState = boolean | null;

type PickChipProps = {
	name: string;
	/** What it would leave. */
	count: number;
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
 * <PickChip name="Drama" count={12} state={null} onPress={press} />
 * ```
 */
export default function PickChip({ name, count, state, onPress }: PickChipProps): ReactNode {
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
				"h-8 max-w-full rounded-full border px-3 text-[13px] font-medium transition-colors",
				state === null && "border-border/70 hover:border-foreground/40 hover:bg-foreground/5",
				state === null && count === 0 && "text-muted-foreground",
				state === true && "border-primary bg-primary font-bold text-primary-foreground",
				state === false && "border-primary text-primary line-through decoration-2",
			)}
		>
			<span className="flex items-baseline gap-1.5">
				<span className="truncate">{name}</span>
				<span className={cn("text-[12px] tabular-nums", state === null && "text-muted-foreground")}>{count}</span>
			</span>
		</button>
	);
}
