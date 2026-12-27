import { CheckSquareIcon, SquareIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { memo, type ReactNode } from "react";

import type { ShareFile } from "../utils/share.ts";

type RowProps = { one: ShareFile; ticked: boolean; onToggle: (id: number) => void };

/** A long manga has more than a thousand of them, and one press changes one. */
const Row = memo(function Row({ one, ticked, onToggle }: RowProps): ReactNode {
	// Constants
	const { file, label } = one;
	const Box = ticked ? CheckSquareIcon : SquareIcon;

	return (
		<li className="[contain-intrinsic-size:auto_36px] [content-visibility:auto]">
			<button
				type="button"
				title={file.path}
				aria-pressed={ticked}
				data-share-file={file.id}
				onClick={(): void => onToggle(file.id)}
				className={cn(FOCUS_RING, "flex h-9 w-full items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors hover:bg-foreground/6")}
			>
				<Box aria-hidden weight={ticked ? "fill" : "regular"} className={cn("size-5 shrink-0", ticked ? "text-primary" : "text-muted-foreground")} />
				<span className="min-w-0 flex-1 truncate font-medium">{label}</span>
				<span className="shrink-0 text-[13px] text-foreground/80 tabular-nums">{formatSizeBytes(file.bytes)}</span>
			</button>
		</li>
	);
});

type ShareAllListProps = {
	files: ReadonlyArray<ShareFile>;
	/** Ids that stay out of the link. */
	left: ReadonlySet<number>;
	onToggle: (id: number) => void;
	/** All of them, or none when all are ticked. */
	onAll: () => void;
};

/**
 * What goes into one link for the series: every file, ticked, with its size.
 *
 * @example
 * ```tsx
 * <ShareAllList files={files} left={left} onToggle={toggle} onAll={toggleAll} />
 * ```
 */
export default function ShareAllList({ files, left, onToggle, onAll }: ShareAllListProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const picked = files.filter(({ file }) => !left.has(file.id));
	const size = formatSizeBytes(picked.reduce((sum, { file }) => sum + file.bytes, 0));

	return (
		<div className="flex min-h-36 shrink flex-col">
			<div className="flex shrink-0 items-center justify-between gap-3 pb-2 text-[13.5px]">
				<p role="status" className="font-medium tabular-nums">
					{picked.length === 0 ? t("series.share.all.nothing") : t("series.share.all.picked", { count: picked.length, size })}
				</p>
				<button
					type="button"
					data-share-tick
					onClick={onAll}
					className={cn(FOCUS_RING, "rounded-full px-2.5 py-1 font-semibold underline-offset-4 hover:underline")}
				>
					{t(left.size === 0 ? "series.share.all.untick" : "series.share.all.tick")}
				</button>
			</div>
			<ul className="m-0 max-h-57 min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] list-none overflow-y-auto overscroll-contain border-y border-border/60 px-0.5 py-1">
				{files.map((one) => (
					<Row one={one} key={one.file.id} onToggle={onToggle} ticked={!left.has(one.file.id)} />
				))}
			</ul>
		</div>
	);
}
