import { ShareNetworkIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type ShareButtonProps = { item: LibraryItem; onClick: () => void; onArt?: boolean; className?: string };

/**
 * Opens *Share* for a series, in ink while some of it is shared. Nothing when none of its files are here.
 *
 * @example
 * ```tsx
 * <ShareButton item={item} onClick={() => edits.share(item.seriesId)} />
 * ```
 */
export default function ShareButton({ item, onClick, onArt = false, className }: ShareButtonProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { shares, title } = item;
	const on = shares.length > 0;

	if (item.onDisk === 0 && !on) return null;
	return (
		<button
			type="button"
			onClick={onClick}
			data-sharing={on}
			title={t(on ? "library.share.on" : "library.share.action")}
			aria-label={t(on ? "library.share.onLabel" : "library.share.label", { name: title })}
			className={cn(
				FOCUS_RING,
				"grid size-8 shrink-0 place-items-center rounded-full transition-colors",
				onArt ? "bg-black/65 text-white hover:bg-black/80" : "text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
				on && !onArt && "text-primary hover:text-primary",
				className,
			)}
		>
			<ShareNetworkIcon aria-hidden weight={on ? "fill" : "bold"} className="size-4" />
		</button>
	);
}
