import { cn } from "@/utils/functions/helpers.ts";
import { Arrive } from "./Entrance.tsx";

import type { ReactNode } from "react";

type CompactLineProps = {
	/** Its place, where the order is yours. */
	place?: number;
	title: ReactNode;
	/** What stands at the end of the line. */
	children: ReactNode;
};

/**
 * One line of the compact layout: a name, ink dots across to its facts, as in a table of contents. No pictures.
 *
 * @example
 * ```tsx
 * <CompactLine title={<Link to={itemPath(item)}>{item.title}</Link>}>12 episodes</CompactLine>
 * ```
 */
export default function CompactLine({ place, title, children }: CompactLineProps): ReactNode {
	return (
		<Arrive className="relative -mx-2 flex h-9 min-w-0 break-inside-avoid items-center gap-2.5 rounded-xl px-2 transition-colors hover:bg-foreground/[0.035]">
			{place !== undefined && (
				<span aria-hidden className="w-5 shrink-0 text-right font-heading text-[14px] font-bold text-primary tabular-nums">
					{place}
				</span>
			)}
			<span className="flex min-w-0 items-center gap-2 text-[13.5px] font-medium text-foreground">{title}</span>
			<span
				aria-hidden
				className={cn("h-1 min-w-3 flex-1 text-foreground/30", "bg-[radial-gradient(currentColor_0.8px,transparent_1px)] bg-size-[6px_4px] bg-repeat-x")}
			/>
			<span className="flex shrink-0 items-center gap-2 text-[12.5px] text-muted-foreground tabular-nums">{children}</span>
		</Arrive>
	);
}
