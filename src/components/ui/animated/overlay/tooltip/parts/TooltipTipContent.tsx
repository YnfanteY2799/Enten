import { LABEL_CELL_CLASS, type Entry, type Morph } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import TipBody from "@/components/ui/animated/overlay/tooltip/parts/TipBody.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";
import type { Transition } from "motion/react";

type TooltipTipContentProps = {
	entries: Array<Entry>;
	morph: Morph;
	/** Where Floating UI put the tip, as one string. */
	place: string;
	stripTransition: Transition;
	className: string;
};

/**
 * Visible tip surface: label strip slides under a clipped box sized to the active cell.
 *
 * Trap: without `layoutDependency` every re-render of the page replays the layout animation from where the tip was before it got its place (the
 * window's corner), and the bubble flies off its arrow. It may only run when the tip really moves or changes size.
 */
export default function TooltipTipContent({ entries, morph, place, stripTransition, className }: TooltipTipContentProps): ReactNode {
	return (
		<m.div
			layout
			layoutDependency={`${place} ${morph.width} ${morph.height}`}
			initial={false}
			data-slot="tooltip-content"
			transition={{ layout: stripTransition }}
			style={{ width: morph.width, height: morph.height }}
			className={cn("relative overflow-hidden rounded-md bg-foreground text-background", className)}
		>
			<m.div className="absolute top-0 left-0 flex items-start" animate={{ x: morph.x }} transition={stripTransition}>
				{entries.map(({ id, icon, label, shortcut }) => (
					<div key={id} className={LABEL_CELL_CLASS}>
						<TipBody icon={icon} label={label} shortcut={shortcut} />
					</div>
				))}
			</m.div>
		</m.div>
	);
}
