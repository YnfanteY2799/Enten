import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The Japanese title under the other one. Nothing when there is none, or when it is the title already.
 *
 * @example
 * ```tsx
 * {show.includes("native") && <NativeTitle item={item} />}
 * ```
 */
export default function NativeTitle({ item, className }: { item: Pick<LibraryItem, "title" | "titleNative">; className?: string }): ReactNode {
	// Constants
	const { title, titleNative } = item;
	if (!titleNative || titleNative === title) return null;

	return (
		<span lang="ja" className={cn("block truncate font-heading text-[12px] text-muted-foreground", className)}>
			{titleNative}
		</span>
	);
}
