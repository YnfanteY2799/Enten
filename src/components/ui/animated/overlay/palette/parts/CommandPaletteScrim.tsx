import { backdropClass, type CommandPaletteBackdrop } from "@/components/ui/animated/overlay/palette/utils/motion.ts";
import { m, type Transition } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type CommandPaletteScrimProps = {
	backdrop: CommandPaletteBackdrop;
	backdropEnter: Transition;
	backdropExit: Transition;
	onDismiss: () => void;
	open: boolean;
};

/** Click-to-dismiss backdrop behind the palette panel. */
export default function CommandPaletteScrim({ open, backdrop, backdropEnter, backdropExit, onDismiss }: CommandPaletteScrimProps): ReactNode {
	return (
		<m.div
			onClick={onDismiss}
			initial={{ opacity: 0 }}
			animate={{ opacity: open ? 1 : 0 }}
			transition={open ? backdropEnter : backdropExit}
			className={cn("absolute inset-0", backdropClass(backdrop), open ? "pointer-events-auto" : "pointer-events-none")}
		/>
	);
}
