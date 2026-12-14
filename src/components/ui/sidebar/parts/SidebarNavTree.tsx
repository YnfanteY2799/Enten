import { childGroupHeight, treeElbow, treeSpine } from "../utils/navTree.ts";
import { EASE_OUT } from "../utils/motion.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

type SidebarNavTreeProps = {
	/** Child ids, in row order; one elbow each. */
	ids: ReadonlyArray<string>;
	/** Row index of the active child, or -1. Its elbow takes the accent. */
	activeIndex: number;
	reduce: boolean;
};

const DRAW = { duration: 0.32, ease: EASE_OUT } as const;
const INSTANT = { duration: 0 } as const;

/**
 * The thin tree connector beside a child group: a spine under the parent icon and a
 * rounded elbow into each child row. It draws in with the group's open; reduced motion skips the draw.
 *
 * @example
 * ```tsx
 * <SidebarNavTree ids={children.map((child) => child.id)} activeIndex={1} reduce={reduce} />
 * ```
 */
export default function SidebarNavTree({ ids, activeIndex, reduce }: SidebarNavTreeProps): ReactNode {
	// Constants
	const height = childGroupHeight(ids.length);
	const from = reduce ? undefined : { pathLength: 0 };

	return (
		<svg
			aria-hidden
			fill="none"
			width={40}
			height={height}
			stroke="currentColor"
			strokeWidth={1.5}
			strokeLinecap="round"
			viewBox={`0 0 40 ${String(height)}`}
			className="pointer-events-none absolute top-0 left-0 z-0 text-foreground/15"
		>
			<m.path d={treeSpine(ids.length)} initial={from} animate={{ pathLength: 1 }} transition={reduce ? INSTANT : DRAW} />
			{ids.map((id, i) => (
				<m.path
					key={id}
					d={treeElbow(i)}
					initial={from}
					animate={{ pathLength: 1 }}
					className={i === activeIndex ? "text-primary/70" : undefined}
					transition={reduce ? INSTANT : { ...DRAW, delay: DRAW.duration * 0.5 + i * 0.03 }}
				/>
			))}
		</svg>
	);
}
