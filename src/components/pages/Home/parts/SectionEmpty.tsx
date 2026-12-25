import useKaomoji from "@/utils/hooks/useKaomoji.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { HOME_FACES } from "../utils/faces.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { HomeBlock, HomeEmptyReason } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SectionEmptyProps = {
	mode: Mode;
	block: HomeBlock;
	reason: HomeEmptyReason;
	/** What the source said, for `error`. */
	error?: string;
	onRetry: () => void;
	busy: boolean;
};

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-8 shrink-0 items-center rounded-full border border-border bg-background/60 px-3.5 text-[12.5px] font-medium transition-colors hover:border-primary/50 hover:bg-primary/10 disabled:opacity-60",
);

/**
 * A section with nothing to show, as one low strip: a face, what belongs here, and the way to get it. Low, because on a new Home most
 * sections are like this at once.
 *
 * Trap: not a loading state. The face is picked on mount: give it a `key` with the reason.
 *
 * @example
 * ```tsx
 * <SectionEmpty key={reason} mode="anime" block={block} reason="no_items" onRetry={refresh} busy={false} />
 * ```
 */
export default function SectionEmpty({ mode, block, reason, error, onRetry, busy }: SectionEmptyProps): ReactNode {
	// Hooks
	const t = useT();
	const face = useKaomoji(`home-${reason}`, HOME_FACES[reason]);

	// Constants
	const plain = reason === "no_items";
	const line = t(plain ? `home.empty.${block.type}` : `home.empty.${reason}`, { mode });
	const hint = reason === "error" ? error : plain ? null : t(`home.empty.${reason}.hint`);

	return (
		<div
			data-empty={`home-${reason}`}
			className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[22px] border border-dashed border-border bg-card/40 px-5 py-4"
		>
			<span data-kaomoji aria-hidden className="font-mono text-[19px] leading-none whitespace-nowrap text-muted-foreground select-none">
				{face}
			</span>
			<div role="status" className="min-w-[14rem] flex-1">
				<p className="text-[14px] font-medium text-pretty text-foreground">{line}</p>
				{hint && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-pretty text-muted-foreground">{hint}</p>}
			</div>
			{reason === "error" ? (
				<button type="button" disabled={busy} onClick={onRetry} className={ACTION}>
					{t(busy ? "home.source.asking" : "home.retry")}
				</button>
			) : reason === "no_source" ? (
				<Link to={`/Home/Sections?sel=${block.id}`} className={ACTION}>
					{t("home.empty.no_source.action")}
				</Link>
			) : reason === "source_off" ? (
				<Link to="/Sources" className={ACTION}>
					{t("home.empty.source_off.action")}
				</Link>
			) : null}
		</div>
	);
}
