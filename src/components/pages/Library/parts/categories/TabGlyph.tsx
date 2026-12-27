import { BookmarkSimpleIcon, BooksIcon } from "@phosphor-icons/react";

import type { TabEntry } from "../ShelfTabs.tsx";
import type { ReactNode } from "react";

/** What kind of shelf a tab is: filled by hand, or by a filter. The Library's own ones have nothing. */
export default function TabGlyph({ kind }: { kind: TabEntry["kind"] }): ReactNode {
	if (kind === "fixed") return null;
	const Glyph = kind === "category" ? BooksIcon : BookmarkSimpleIcon;
	return <Glyph aria-hidden weight="fill" className="size-3.5 shrink-0 text-primary" />;
}
