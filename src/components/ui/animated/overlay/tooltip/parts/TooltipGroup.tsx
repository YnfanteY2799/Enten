import { useEffect, useEffectEvent, useRef, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { useTooltip } from "./utils.ts";

/**
 * Keeps the tip open while the pointer travels across clustered triggers.
 * Listeners are attached imperatively — a static div must not declare JSX mouse handlers.
 */
export default function TooltipGroup({ children, className }: { children: ReactNode; className?: string }): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);

	// Hooks
	const { cancelHide, scheduleHide } = useTooltip();

	// Memoized Functions
	const onCancelHide = useEffectEvent(cancelHide);
	const onScheduleHide = useEffectEvent(scheduleHide);

	// Effects
	useEffect(() => {
		const el = rootRef.current;
		if (!el) return;

		el.addEventListener("mouseenter", onCancelHide);
		el.addEventListener("mouseleave", onScheduleHide);
		return () => {
			el.removeEventListener("mouseenter", onCancelHide);
			el.removeEventListener("mouseleave", onScheduleHide);
		};
	}, []);

	return (
		<div ref={rootRef} className={cn("relative inline-flex", className)}>
			{children}
		</div>
	);
}
