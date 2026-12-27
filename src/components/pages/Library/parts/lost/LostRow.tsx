import { CheckSquareIcon, SquareIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { canReturn, lostName } from "../../utils/lost.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LostFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type LostRowProps = {
	lost: LostFile;
	/** The buttons below are about it. */
	marked: boolean;
	disabled: boolean;
	onToggle: () => void;
};

/**
 * One lost file: which episode it was, what it was like, and where it can come from. Pressing it marks it.
 *
 * @example
 * ```tsx
 * <LostRow lost={lost} marked={!left.has(lost.file.id)} disabled={busy} onToggle={toggle} />
 * ```
 */
export default function LostRow({ lost, marked, disabled, onToggle }: LostRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { id, name, path, bytes, resolution, group } = lost.file;
	const unit = lostName(lost, t);
	const facts = [resolution, group].filter(Boolean).join(" · ");
	const source = t(lost.from === "torrent" ? "library.lost.from.torrent" : canReturn(lost) ? "library.lost.from.search" : "library.lost.from.nowhere");
	const Box = marked ? CheckSquareIcon : SquareIcon;

	return (
		<li>
			<button
				type="button"
				title={path}
				data-lost={id}
				disabled={disabled}
				onClick={onToggle}
				aria-pressed={marked}
				aria-label={[unit, name, facts, formatSizeBytes(bytes), source].filter(Boolean).join(". ")}
				className={cn(
					FOCUS_RING,
					"flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-foreground/6 disabled:pointer-events-none",
				)}
			>
				<Box aria-hidden weight={marked ? "fill" : "regular"} className={cn("size-5 shrink-0", marked ? "text-primary" : "text-muted-foreground")} />
				<b className="w-22 shrink-0 font-heading text-[15px] tabular-nums">{unit}</b>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2 text-[14px]">
						<span className="truncate font-medium">{facts || name}</span>
						<span className="shrink-0 text-foreground/80 tabular-nums">{formatSizeBytes(bytes)}</span>
					</span>
					{facts && <span className="block truncate text-[12.5px] text-muted-foreground">{name}</span>}
				</span>
				<span className="max-w-44 shrink-0 text-right text-[12.5px] text-pretty text-foreground/80 max-sm:hidden">{source}</span>
			</button>
		</li>
	);
}
