import { cn } from "@/utils/functions/helpers.ts";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type CardActionProps = {
	icon: Icon;
	label: string;
	/** It is working (a test, a fetch): the icon turns and a click does nothing. */
	busy?: boolean;
	/** It cannot run now (a search is out): a click does nothing, and the icon stays still. */
	disabled?: boolean;
	onClick: () => void;
};

/**
 * The button beside a side card's title (*Test all*, *Refresh*): round and icon-only in the side column, with its words once the card is
 * wide. The words stay for screen readers either way, and as the tooltip.
 *
 * @example
 * ```tsx
 * <CardAction icon={ArrowClockwiseIcon} label="Refresh" busy={isFetching} onClick={refetch} />
 * ```
 */
export default function CardAction({ icon: ActionIcon, label, busy = false, disabled = false, onClick }: CardActionProps): ReactNode {
	// Constants
	const idle = !busy && !disabled;

	return (
		<button
			type="button"
			title={label}
			aria-disabled={!idle}
			onClick={(): void => {
				if (idle) onClick();
			}}
			className={cn(
				"inline-flex size-8 shrink-0 items-center justify-center gap-1.5 rounded-full bg-foreground/8 text-[12.5px] font-medium transition-colors @min-[30rem]:w-auto @min-[30rem]:px-3",
				"focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
				idle ? "text-foreground hover:bg-foreground/15" : "cursor-default text-muted-foreground",
			)}
		>
			<ActionIcon aria-hidden weight="bold" className={cn("size-3.5", busy && "motion-safe:animate-spin")} />
			<span className="sr-only @min-[30rem]:not-sr-only">{label}</span>
		</button>
	);
}
