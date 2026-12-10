import { useCallback, useEffect, useState } from "react";
import { isTypingTarget } from "./isTypingTarget.ts";

type Options = {
	reduce: boolean;
	collapsedPref: boolean;
	forceCollapsed: boolean;
	handleCollapseShortcut: boolean;
	collapseMotion?: "animate" | "instant";
	onCollapsedChange: (next: boolean) => void;
};

type SidebarCollapse = { collapsed: boolean; widthInstant: boolean; toggle: (source: "pointer" | "keyboard") => void };

/** Collapsed state, the pointer/keyboard toggle, and the ⌘/Ctrl+B shortcut. Keyboard and reduced motion collapse instantly. */
export default function useSidebarCollapse(args: Options): SidebarCollapse {
	// Args
	const { collapsedPref, forceCollapsed, onCollapsedChange, reduce, handleCollapseShortcut, collapseMotion } = args;

	// State
	const [motionMode, setMotionMode] = useState<"animate" | "instant">("instant");

	// Constants
	const collapsed = forceCollapsed || collapsedPref;
	const widthInstant = (collapseMotion ?? motionMode) === "instant" || reduce;

	// Memoized Functions
	const toggle = useCallback(
		(source: "pointer" | "keyboard"): void => {
			if (forceCollapsed) return;
			setMotionMode(source === "keyboard" || reduce ? "instant" : "animate");
			onCollapsedChange(!collapsedPref);
		},
		[forceCollapsed, reduce, onCollapsedChange, collapsedPref],
	);

	// Functions
	function onCollapseShortcut(): (() => void) | undefined {
		if (!handleCollapseShortcut) return;
		const onKey = (e: globalThis.KeyboardEvent): void => {
			if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "b" && !isTypingTarget(e.target)) {
				e.preventDefault();
				toggle("keyboard");
			}
		};
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}

	// Effects
	useEffect(onCollapseShortcut, [toggle, handleCollapseShortcut]);

	return { collapsed, widthInstant, toggle };
}
