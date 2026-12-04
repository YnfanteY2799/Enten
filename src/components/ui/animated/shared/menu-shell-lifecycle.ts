import { useEffect, useLayoutEffect, useRef } from "react";

/** Shell animation completion + blur cleanup — shared by dropdown/combobox/popover popups. */
export type MenuShellAnimationDefinition = string | { opacity?: number };

/** Longer than the slowest shell exit (`MOTION_DURATION.exit` = 160ms) so a missed complete cannot pin the portal. */
export const MENU_SHELL_UNMOUNT_FALLBACK_MS = 400;

export function releaseMenuShellBlurFilter(node: HTMLElement | null): void {
	node && node.style.removeProperty("filter");
}

export function isMenuShellEnterComplete(definition: MenuShellAnimationDefinition): boolean {
	return definition === "open";
}

export function isMenuShellExitComplete(definition: MenuShellAnimationDefinition): boolean {
	return definition === "closed";
}

/** Release the portal after exit. No-ops when `keepMounted`. Times out if Motion never fires complete. */
export function useMenuShellExitUnmount(open: boolean, keepMounted: boolean, unmount: (() => void) | undefined): void {
	const unmountRef = useRef(unmount);

	useLayoutEffect(() => {
		unmountRef.current = unmount;
	}, [unmount]);

	function scheduleExitUnmountFallback(): (() => void) | undefined {
		if (open || keepMounted) return;
		const id = window.setTimeout(() => unmountRef.current?.(), MENU_SHELL_UNMOUNT_FALLBACK_MS);
		return () => clearTimeout(id);
	}

	useEffect(scheduleExitUnmountFallback, [keepMounted, open]);
}
