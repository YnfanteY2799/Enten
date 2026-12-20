import type { LayoutState } from "@/types/layout.ts";
import type { ReactNode } from "react";

/** Page content. If omitted and the layout is mounted as a route, `<PageTransition />` wraps the outlet. */
export type AppLayoutProps = { children?: ReactNode };

export type CollapseMotion = "animate" | "instant";

export type ShellSidebarProps = {
	setMotionMode: (mode: CollapseMotion) => void;
};

declare global {
	interface Window {
		/** Debug handle for the current layout state, published by `MainAppProvider`. */
		__entenLayout?: LayoutState;
	}
}
