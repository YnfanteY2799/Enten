import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import { CheckIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { torrentDetails } from "@/api/Torrents/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import { useState, type ReactNode } from "react";

/**
 * Copies the magnet link of something that is shared, again. When that fails the button says so itself: it stands in dialogs, which cover a toast.
 *
 * @example
 * ```tsx
 * <CopyLink torrentId={share.torrentId} name={item.title} />
 * ```
 */
export default function CopyLink({ torrentId, name, className }: { torrentId: number; name: string; className?: string }): ReactNode {
	// State
	const [failed, setFailed] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();

	// Functions
	async function onCopy(): Promise<void> {
		setFailed(false);
		try {
			const { magnet } = await torrentDetails(torrentId);
			await copy(magnet);
		} catch {
			setFailed(true);
		}
	}

	return (
		<button
			type="button"
			onClick={(): void => void onCopy()}
			aria-label={failed ? undefined : t("library.shared.copy.label", { name })}
			className={cn(
				FOCUS_RING,
				"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[13px] font-semibold transition-colors hover:border-foreground/30 hover:bg-foreground/5",
				className,
			)}
		>
			{copied ? <CheckIcon aria-hidden weight="bold" className="size-4 text-primary" /> : <LinkSimpleIcon aria-hidden weight="bold" className="size-4" />}
			{t(failed ? "library.shared.noLink" : copied ? "series.share.copied" : "library.shared.copy")}
		</button>
	);
}
