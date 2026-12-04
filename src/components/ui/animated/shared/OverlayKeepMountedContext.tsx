import { createContext, useContext, type ReactNode } from "react";

const OverlayKeepMountedContext = createContext<boolean | undefined>(undefined);

/**
 * Page- or section-level override for portaled overlay `keepMounted` (Dialog, Dropdown, Combobox, Popover).
 * Descendants read this via {@link useOverlayKeepMounted}; an explicit prop still wins.
 *
 * @example
 * ```tsx
 * <OverlayKeepMountedProvider keepMounted>{children}</OverlayKeepMountedProvider>
 * ```
 */
export function OverlayKeepMountedProvider({ keepMounted, children }: { keepMounted: boolean; children: ReactNode }): ReactNode {
	return <OverlayKeepMountedContext.Provider value={keepMounted}>{children}</OverlayKeepMountedContext.Provider>;
}

/** Resolves explicit prop → nearest provider → `false` (release portal DOM after exit on dense pages). */
export function useOverlayKeepMounted(explicit?: boolean): boolean {
	const inherited = useContext(OverlayKeepMountedContext);
	return explicit !== undefined ? explicit : (inherited ?? false);
}
