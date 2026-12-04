import { LABEL_CELL_CLASS, type Entry, type Morph } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import TipBody from "@/components/ui/animated/overlay/tooltip/parts/TipBody.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";
import type { Transition } from "motion/react";

type TooltipTipContentProps = {
	entries: Array<Entry>;
	morph: Morph;
	stripTransition: Transition;
	className: string;
};

/** Visible tip surface: label strip slides under a clipped box sized to the active cell. */
export default function TooltipTipContent({ entries, morph, stripTransition, className }: TooltipTipContentProps): ReactNode {
	return (
		<m.div
			layout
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
