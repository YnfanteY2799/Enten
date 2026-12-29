import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { gapsText } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { gapsPath } from "../utils/lost.ts";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type GapsLinkProps = {
	item: LibraryItem;
	/** White on a cover. */
	onArt?: boolean;
	className?: string;
};

/**
 * The numbers left out in the middle of a series, with *Find* for only those (D-93). Nothing while there is no gap.
 *
 * @example
 * ```tsx
 * <GapsLink item={item} />
 * ```
 */
export default function GapsLink({ item, onArt = false, className }: GapsLinkProps): ReactNode {
	// Hooks
	const t = useT();

	if (item.gaps.length === 0) return null;

	// Constants
	const list = gapsText(item, t, onArt ? 2 : 3);

	return (
		<Link
			to={gapsPath(item.seriesId)}
			aria-label={t("library.gaps.find.label", { list, name: item.title })}
			className={cn(
				FOCUS_RING,
				"flex h-9 min-w-0 items-center gap-2 rounded-[12px] px-3 text-[13px] transition-colors",
				onArt ? "bg-white/14 text-white hover:bg-white/24" : "bg-amber-500/12 text-foreground hover:bg-amber-500/20",
				className,
			)}
		>
			<span title={list} className="min-w-0 flex-1 truncate tabular-nums">
				{onArt ? list : t("library.gaps.card", { list })}
			</span>
			<span className="inline-flex shrink-0 items-center gap-1.5 font-semibold">
				<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
				{t("library.gaps.find")}
			</span>
		</Link>
	);
}
