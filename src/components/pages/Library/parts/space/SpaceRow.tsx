import { CheckSquareIcon, HeartIcon, SquareIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { SpaceLine } from "../../utils/useSpace.ts";
import type { ReactNode } from "react";

type SpaceRowProps = {
	line: SpaceLine;
	/** The largest of the list, for the length of the bar. */
	most: number;
	marked: boolean;
	disabled: boolean;
	onToggle: () => void;
};

/**
 * One series with something watched on this computer: how much of it, since when, and a bar to compare it with the others.
 *
 * @example
 * ```tsx
 * <SpaceRow line={line} most={most} marked={marked.has(line.item.seriesId)} disabled={busy} onToggle={toggle} />
 * ```
 */
export default function SpaceRow({ line, most, marked, disabled, onToggle }: SpaceRowProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const { item, seen } = line;
	const Box = marked ? CheckSquareIcon : SquareIcon;
	const words = [
		t("library.freeUp.files", { mode: item.mode, count: seen.fileIds.length, all: seen.bytes >= item.bytes ? "yes" : "no" }),
		seen.at !== null && t("library.freeUp.last", { date: new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(seen.at) }),
		seen.shared > 0 && t("library.freeUp.shared", { count: seen.shared }),
	].filter(Boolean);

	return (
		<li className="border-b border-border/60 last:border-0">
			<button
				type="button"
				disabled={disabled}
				onClick={onToggle}
				aria-pressed={marked}
				data-space={item.seriesId}
				aria-label={[item.title, item.favorite !== null && t("library.freeUp.favorite"), ...words, formatSizeBytes(seen.bytes)].filter(Boolean).join(". ")}
				className={cn(
					FOCUS_RING,
					"flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-foreground/6 disabled:pointer-events-none",
				)}
			>
				<Box aria-hidden weight={marked ? "fill" : "regular"} className={cn("size-5 shrink-0", marked ? "text-primary" : "text-muted-foreground")} />
				<ShelfPicture item={item} className="h-15 w-10 shrink-0 rounded-[7px]" />
				<span className="min-w-0 flex-1">
					<span className="flex items-center gap-1.5">
						<span className="truncate text-[15px] font-semibold">{item.title}</span>
						{item.favorite !== null && <HeartIcon aria-hidden weight="fill" className="size-3.5 shrink-0 text-primary" />}
					</span>
					<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">{words.join(" · ")}</span>
					<span aria-hidden className="mt-1.5 block h-1 rounded-full bg-foreground/8">
						<span
							className={cn("block h-full rounded-full transition-colors", marked ? "bg-primary" : "bg-foreground/30")}
							style={{ width: `${String(Math.max(2, Math.round((seen.bytes / most) * 100)))}%` }}
						/>
					</span>
				</span>
				<b className="w-20 shrink-0 text-right text-[14px] font-semibold tabular-nums">{formatSizeBytes(seen.bytes)}</b>
			</button>
		</li>
	);
}
