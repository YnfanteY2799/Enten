import { SIZES, type SwitchSize } from "@/components/ui/animated/form/switch/utils/switch-shared.ts";
import type { SwitchMotionConfig } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
import Loader from "@/components/ui/animated/Icons/loaders/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

type SwitchThumbProps = {
	checked: boolean;
	busy: boolean;
	squish: boolean;
	staticMotion: boolean;
	size: SwitchSize;
	motion: SwitchMotionConfig;
};

/**
 * Sliding thumb. Squashes on press; shows a spinner while the field is busy.
 */
export function SwitchThumb({ checked, busy, squish, staticMotion, size, motion }: SwitchThumbProps): ReactNode {
	// Constants
	const metrics = SIZES[size];

	return (
		<m.div
			initial={false}
			style={{ originX: checked ? 1 : 0, originY: 0.5 }}
			transition={staticMotion ? motion.thumb : { x: motion.thumb, scaleX: motion.press, scaleY: motion.press }}
			animate={{
				x: checked ? metrics.travel : "0rem",
				scaleX: squish ? motion.squishX : 1,
				scaleY: squish ? motion.squishY : 1,
			}}
			className={cn("pointer-events-none absolute grid place-items-center rounded-full bg-background shadow-md will-change-transform", metrics.thumb)}
		>
			{busy ? <Loader variant="ascii-line" size={metrics.loader} className="text-muted-foreground" /> : null}
		</m.div>
	);
}
