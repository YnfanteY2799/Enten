import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { StackIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

type StackCountProps = {
	count: number;
	/** Only the number: there is no room for the word. */
	short?: boolean;
	className?: string;
};

/**
 * *3 parts*, on a card that stands for a story. For the eye: the link says it too.
 *
 * @example
 * ```tsx
 * <StackCount count={3} className="absolute -top-3 left-2.5" />
 * ```
 */
export default function StackCount({ count, short = false, className }: StackCountProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	return (
		<span
			aria-hidden
			data-stack-count={count}
			className={cn(
				"inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-foreground px-2 text-[11.5px] font-semibold whitespace-nowrap text-background tabular-nums",
				short && "px-1.5",
				className,
			)}
		>
			<StackIcon weight="bold" className="size-3" />
			{short ? intl.formatNumber(count) : t("library.stack.parts", { count })}
		</span>
	);
}
