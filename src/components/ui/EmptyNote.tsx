import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type EmptyNoteProps = { children: ReactNode; className?: string };

/**
 * Dashed box that says why a list is empty.
 *
 * Trap: not a loading state. Show it only once the list is known to be empty.
 *
 * @example
 * ```tsx
 * <EmptyNote>Repositories you add will be listed here.</EmptyNote>
 * ```
 */
export default function EmptyNote({ children, className }: EmptyNoteProps): ReactNode {
	return (
		<p className={cn("rounded-2xl border border-dashed border-border px-6 py-10 text-center text-[13.5px] text-muted-foreground", className)}>{children}</p>
	);
}
