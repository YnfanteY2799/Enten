import { createContext, useContext } from "react";

import type { LayoutState } from "@/types/layout.ts";

export const LayoutContext = createContext<LayoutState | null>(null);

export function useLayout(): LayoutState {
	const ctx = useContext(LayoutContext);
	if (!ctx) throw new Error("useLayout must be used within an AppLayout");
	return ctx;
}

/** Like `useLayout`, but returns `null` outside a layout (for optional consumers). */
export function useOptionalLayout(): LayoutState | null {
	return useContext(LayoutContext);
}
