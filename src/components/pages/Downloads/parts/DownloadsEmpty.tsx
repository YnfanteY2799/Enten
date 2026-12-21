import { LinkSimpleIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { EMPTY_FACES } from "../utils/emptyStates.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { DownloadsTab } from "../utils/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5",
);

/**
 * An empty tab: a random kaomoji and what would be here.
 *
 * @example
 * ```tsx
 * <DownloadsEmpty tab="paused" mode="anime" onAdd={openAddDialog} />
 * ```
 */
export default function DownloadsEmpty({ tab, mode, onAdd }: { tab: DownloadsTab; mode: Mode; onAdd: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<KaomojiEmpty
			key={`${mode}-${tab}`}
			kind={`downloads-${tab}`}
			faces={EMPTY_FACES[tab]}
			line={t(`downloads.empty.${tab}`)}
			hint={t(tab === "completed" ? `downloads.empty.completedHint.${mode}` : `downloads.empty.${tab}Hint`)}
			action={
				tab === "direct" ? (
					<button type="button" onClick={onAdd} className={ACTION}>
						<LinkSimpleIcon weight="bold" className="size-3.5" />
						{t("downloads.direct.add")}
					</button>
				) : tab === "all" || tab === "downloading" ? (
					<Link to="/Search" className={ACTION}>
						<MagnifyingGlassIcon weight="bold" className="size-3.5" />
						{t("downloads.empty.search")}
					</Link>
				) : null
			}
		/>
	);
}
