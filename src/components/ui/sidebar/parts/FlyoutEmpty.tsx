import FlyoutRow from "./FlyoutRow.tsx";

import type { ReactNode } from "react";

/**
 * Honest empty line for a flyout body: says what is missing and, when there is one, the next step.
 *
 * @example
 * ```tsx
 * <FlyoutEmpty>Nothing in your library yet.</FlyoutEmpty>
 * ```
 */
export default function FlyoutEmpty({ children }: { children: ReactNode }): ReactNode {
	return (
		<FlyoutRow as="div" index={0} className="rounded-lg border border-dashed border-border/80 px-2.5 py-2 text-[12px] leading-snug text-muted-foreground">
			{children}
		</FlyoutRow>
	);
}
