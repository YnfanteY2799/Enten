import type { ReactNode } from "react";

/**
 * Small caps heading between rows inside one `SettingSection` card.
 *
 * @example
 * ```tsx
 * <SettingGroupTitle>VPN guard</SettingGroupTitle>
 * ```
 */
export default function SettingGroupTitle({ children }: { children: ReactNode }): ReactNode {
	return (
		<h3 className="border-b border-border/50 pt-5 pb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase first:pt-4">{children}</h3>
	);
}
