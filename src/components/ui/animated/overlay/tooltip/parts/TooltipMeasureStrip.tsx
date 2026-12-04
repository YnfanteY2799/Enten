import { LABEL_CELL_CLASS, type Entry } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import TipBody from "@/components/ui/animated/overlay/tooltip/parts/TipBody.tsx";

import type { ReactNode } from "react";

type TooltipMeasureStripProps = {
	entries: Array<Entry>;
	setLabelEl: (id: string, el: HTMLElement | null) => void;
};

/** Hidden strip that measures each label cell; the visible tip morphs to the active cell's size. */
export default function TooltipMeasureStrip({ entries, setLabelEl }: TooltipMeasureStripProps): ReactNode {
	return (
		<div inert aria-hidden style={{ visibility: "hidden" }} className="pointer-events-none fixed top-0 left-0 -z-10 flex w-max items-start">
			{entries.map(({ id, icon, label, shortcut }) => (
				<div key={id} ref={(el) => setLabelEl(id, el)} className={LABEL_CELL_CLASS}>
					<TipBody icon={icon} label={label} shortcut={shortcut} />
				</div>
			))}
		</div>
	);
}
