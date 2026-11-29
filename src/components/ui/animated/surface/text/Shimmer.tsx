import { cn } from "@/utils/functions/helpers.ts";

import type { CSSProperties, ElementType, ReactNode } from "react";

/** Marker class for the `@keyframes text-shimmer` rule in `src/css/styles.css`. */
const TEXT_SHIMMER_CLASS_NAME =
	"text-shimmer bg-[length:200%_100%] bg-clip-text text-transparent bg-[linear-gradient(110deg,var(--muted-foreground)_30%,var(--foreground)_50%,var(--muted-foreground)_70%)]";

export interface TextShimmerProps {
	children: ReactNode;
	className?: string;
	duration?: number;
	as?: ElementType;
}

function textShimmerStyle(duration: number): CSSProperties {
	return { animation: `text-shimmer ${duration}s linear infinite` };
}

/**
 * Sweep highlight via `bg-clip-text`. Owns its line box — parents that use
 * `leading-none` (Label, Button) would otherwise chop descenders (`g`, `y`).
 * Keyframes live in `src/css/styles.css`.
 *
 * @example
 * ```tsx
 * <TextShimmer as="span">Checking availability…</TextShimmer>
 * ```
 */
export default function TextShimmer({ children, as: Comp = "span", duration = 2.5, className }: TextShimmerProps): ReactNode {
	return (
		/* leading + pb: bg-clip-text paints only inside the line box; tight leading clips g/y */
		<Comp style={textShimmerStyle(duration)} className={cn("inline-block pb-[0.12em] leading-normal", TEXT_SHIMMER_CLASS_NAME, className)}>
			{children}
		</Comp>
	);
}
