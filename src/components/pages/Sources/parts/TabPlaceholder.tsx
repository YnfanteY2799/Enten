import type { ReactNode } from "react";

/**
 * Stand-in body for a tab whose real content belongs to a later block.
 *
 * Trap: not a loading state. It never goes away by itself; each block deletes its own use of it.
 *
 * @example
 * ```tsx
 * <TabPlaceholder>Repositories you add will be listed here.</TabPlaceholder>
 * ```
 */
export default function TabPlaceholder({ children }: { children: ReactNode }): ReactNode {
	return <p className="rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13.5px] text-muted-foreground">{children}</p>;
}
