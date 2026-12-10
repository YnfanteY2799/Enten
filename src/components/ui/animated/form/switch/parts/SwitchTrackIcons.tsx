import { SIZES, toneCheckedIconClass, type SwitchSize, type SwitchTone } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { m, type Transition } from "motion/react";

import type { ReactNode } from "react";

type SwitchTrackIconsProps = {
	checked: boolean;
	tone: SwitchTone;
	size: SwitchSize;
	trackTransition: Transition;
	uncheckedIcon?: ReactNode;
	checkedIcon?: ReactNode;
};

/**
 * End-cap icons inside the track. Opacity crossfades with the checked state.
 */
export function SwitchTrackIcons({ checked, tone, size, trackTransition, uncheckedIcon, checkedIcon }: SwitchTrackIconsProps): ReactNode {
	// Constants
	const metrics = SIZES[size];

	return (
		<span aria-hidden className={cn("pointer-events-none absolute inset-0 flex items-center justify-between", metrics.iconInset)}>
			<m.span
				initial={false}
				animate={{ opacity: checked ? 0 : 0.9 }}
				transition={trackTransition}
				className={cn("grid place-items-center text-background", metrics.icon)}
			>
				{uncheckedIcon}
			</m.span>
			<m.span
				initial={false}
				animate={{ opacity: checked ? 0.9 : 0 }}
				transition={trackTransition}
				className={cn("grid place-items-center", toneCheckedIconClass(tone), metrics.icon)}
			>
				{checkedIcon}
			</m.span>
		</span>
	);
}
