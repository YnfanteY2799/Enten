import { shelfProgress } from "../utils/shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { CSSProperties, ReactNode } from "react";

/**
 * How far along a series is, as a line of dithered ink. Nothing while its length is not known. Decorative: the count stands beside it.
 *
 * @example
 * ```tsx
 * <ShelfProgress item={item} />
 * ```
 */
export default function ShelfProgress({ item }: { item: LibraryItem }): ReactNode {
	// Constants
	const progress = shelfProgress(item);
	if (progress === null) return null;

	return <span aria-hidden className="lib-track mt-0!" style={{ "--p": progress } as CSSProperties} />;
}
