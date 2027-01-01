import { BookmarkSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type SaveSearchProps = {
	saved: boolean;
	/** Saved, but with other filters than the screen's. */
	changed: boolean;
	busy: boolean;
	onToggle: () => void;
};

/**
 * *Save search* (F70). Saved already, it can be taken back, or brought up to the filters on the screen.
 *
 * @example
 * ```tsx
 * <SaveSearch saved={false} changed={false} busy={false} onToggle={save} />
 * ```
 */
export default function SaveSearch({ saved, changed, busy, onToggle }: SaveSearchProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			aria-pressed={changed ? undefined : saved}
			aria-disabled={busy}
			onClick={(): void => {
				if (!busy) onToggle();
			}}
			className={cn(
				"inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
				saved && !changed ? "border-primary/35 bg-primary/12 text-foreground" : "border-border/80 bg-card/60 text-foreground hover:border-border",
			)}
		>
			<BookmarkSimpleIcon aria-hidden weight={saved ? "fill" : "bold"} className={cn("size-3.5", saved && "text-primary")} />
			{t(changed ? "search.saved.update" : saved ? "search.saved.saved" : "search.saved.save")}
		</button>
	);
}
