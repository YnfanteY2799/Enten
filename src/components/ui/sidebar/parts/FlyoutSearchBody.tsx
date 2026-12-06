import { healthDotClass } from "../utils/flyoutMeta.ts";
import { cn } from "@/utils/functions/helpers.ts";
import FlyoutEmpty from "./FlyoutEmpty.tsx";
import FlyoutRow from "./FlyoutRow.tsx";

import type { SidebarData } from "../utils/types.ts";
import type { ReactNode } from "react";

const CHIP = "inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-foreground/[0.04] px-2 py-0.5 text-[11.5px] font-medium";

/** Source chips for the search flyout. */
export default function FlyoutSearchBody({ data }: { data: SidebarData }): ReactNode {
	if (data.sources.length === 0) return <FlyoutEmpty>No sources yet. Add one under Sources and search reaches it.</FlyoutEmpty>;

	return (
		<ul className="flex flex-wrap gap-1.5 px-1 py-0.5">
			{data.sources.map((source, i) => (
				<FlyoutRow key={source.id} index={i} className={CHIP}>
					<span className={cn("size-1.5 rounded-full", healthDotClass(source.health))} />
					{source.name}
				</FlyoutRow>
			))}
		</ul>
	);
}
