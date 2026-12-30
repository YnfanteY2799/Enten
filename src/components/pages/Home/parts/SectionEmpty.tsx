import useKaomoji from "@/utils/hooks/useKaomoji.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { HOME_FACES } from "../utils/faces.ts";
import { EMPTY_ACTION } from "../utils/looks.ts";
import EmptyShape from "./EmptyShape.tsx";
import { Link } from "react-router";

import type { HomeBlock, HomeBlockType, HomeEmptyReason } from "@/api/Home/index.ts";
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
	/** There is a source to search. Without one, finding something starts there. */
	hasSource: boolean;
};

/** Filled by something you can go and find. */
const FIND: ReadonlySet<HomeBlockType> = new Set(["continue", "tonight_30", "recently_added", "recently_downloaded", "ready_offline", "unread_volumes"]);
/** Filled by what you do with the series you have. */
const PLANNED: ReadonlySet<HomeBlockType> = new Set(["plan_list", "play_queue", "almost_done"]);
/** Asks something you chose: another choice may find more. */
const CHOSEN: ReadonlySet<HomeBlockType> = new Set(["by_genre", "because_you", "custom_filter", "source_latest"]);

/**
 * Where a section with nothing to show sends you. None where the empty section is the answer, like a day on which nothing airs.
 * ponytail: `/Following` and `/Calendar` join in once those pages exist.
 */
function wayOut(block: HomeBlock, reason: HomeEmptyReason, hasSource: boolean): { to: string; key: string } | null {
	const setup = `/Home/Sections?sel=${block.id}`;
	if (reason === "no_source") return { to: setup, key: "home.empty.no_source.action" };
	if (reason === "source_off") return { to: "/Sources", key: "home.empty.source_off.action" };
	if (reason !== "no_items") return null;
	if (PLANNED.has(block.type)) return { to: "/Library?tab=all", key: "home.empty.library" };
	if (FIND.has(block.type)) return hasSource ? { to: "/Search", key: "home.empty.find" } : { to: "/Sources", key: "home.spot.empty.source" };
	return CHOSEN.has(block.type) ? { to: setup, key: `home.empty.${block.type}.action` } : null;
}

/**
 * A section with nothing to show: a face, what belongs here and the way to get it, beside the shape the section has when it is full.
 *
 * Trap: not a loading state. The face is picked on mount: give it a `key` with the reason.
 *
 * @example
 * ```tsx
 * <SectionEmpty key={reason} mode="anime" block={block} reason="no_items" onRetry={refresh} busy={false} hasSource />
 * ```
 */
export default function SectionEmpty({ mode, block, reason, error, onRetry, busy, hasSource }: SectionEmptyProps): ReactNode {
	// Hooks
	const t = useT();
	const face = useKaomoji(`home-${reason}`, HOME_FACES[reason]);

	// Constants
	const plain = reason === "no_items";
	const line = t(plain ? `home.empty.${block.type}` : `home.empty.${reason}`, { mode });
	const hint = reason === "error" ? error : plain ? null : t(`home.empty.${reason}.hint`);
	const way = wayOut(block, reason, hasSource);

	return (
		<div
			data-empty={`home-${reason}`}
			className="relative flex min-h-34 items-center overflow-hidden rounded-(--pic,24px) border border-dashed border-border bg-card/40"
		>
			<div className="relative z-10 flex w-full flex-col items-start gap-3.5 px-6 py-5 @2xl:max-w-[30rem]">
				<div className="flex items-center gap-4">
					<span data-kaomoji aria-hidden className="font-mono text-[20px] leading-none whitespace-nowrap text-muted-foreground select-none">
						{face}
					</span>
					<div role="status" className="min-w-0">
						<p className="text-[14.5px] font-medium text-pretty text-foreground">{line}</p>
						{hint && <p className="mt-0.5 line-clamp-2 text-[12.5px] text-pretty text-muted-foreground">{hint}</p>}
					</div>
				</div>
				{reason === "error" ? (
					<button type="button" disabled={busy} onClick={onRetry} className={EMPTY_ACTION}>
						{t(busy ? "home.source.asking" : "home.retry")}
					</button>
				) : (
					way && (
						<Link to={way.to} className={EMPTY_ACTION}>
							{t(way.key)}
						</Link>
					)
				)}
			</div>
			<EmptyShape
				block={block}
				className="absolute inset-y-5 right-0 left-[min(30rem,52%)] [mask-image:linear-gradient(to_right,black_40%,transparent)] @max-2xl:hidden"
			/>
		</div>
	);
}
