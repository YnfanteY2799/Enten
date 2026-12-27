import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { ReactNode } from "react";

/**
 * The link at the end of a settings row that goes on somewhere else.
 *
 * @example
 * ```tsx
 * <PillLink to="/Library?settings=1">Open</PillLink>
 * ```
 */
export default function PillLink({ to, children }: { to: string; children: ReactNode }): ReactNode {
	return (
		<Link
			to={to}
			className={cn(FOCUS_RING, "inline-flex h-8 items-center rounded-full border border-border px-4 text-[13px] font-medium hover:bg-foreground/5")}
		>
			{children}
		</Link>
	);
}
