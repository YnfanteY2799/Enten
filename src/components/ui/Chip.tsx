import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type ChipTone = "outline" | "warning";

type ChipProps = {
	/** Leave out to color the chip with `className`. */
	tone?: ChipTone;
	children: ReactNode;
	className?: string;
};

const TONE_CLASS: Record<ChipTone, string> = {
	outline: "text-muted-foreground ring-1 ring-border/80",
	warning: "text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-400",
};

/**
 * Small read-only label: a source type, a release group, a Safety verdict.
 *
 * @example
 * ```tsx
 * <Chip tone="warning">18+</Chip>
 * ```
 */
export default function Chip({ tone, children, className }: ChipProps): ReactNode {
	return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", tone && TONE_CLASS[tone], className)}>{children}</span>;
}
