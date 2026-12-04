import { indicatorRadius, TABS_INDICATOR_TRANSITION, type IndicatorBox, type TabsVariant } from "./utils.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

interface ISlidingIndicatorProps {
	variant: TabsVariant;
	className?: string;
	box: IndicatorBox;
	motionOn: boolean;
}

export default function SlidingIndicator({ box, variant, motionOn, className }: ISlidingIndicatorProps): ReactNode {
	// Constants
	const radius = indicatorRadius(variant);

	return !motionOn ? (
		<span
			aria-hidden
			className={cn("pointer-events-none absolute top-0 left-0 z-0 bg-primary", radius, className)}
			style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height }}
		/>
	) : (
		<m.span
			aria-hidden
			layout
			initial={false}
			transition={TABS_INDICATOR_TRANSITION}
			style={{ width: box.width, height: box.height }}
			animate={{ x: box.x, y: box.y }}
			className={cn("pointer-events-none absolute top-0 left-0 z-0 bg-primary", radius, className)}
		/>
	);
}
