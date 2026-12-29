import { CheckSquareIcon, FolderOpenIcon, SquareIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { problemWords } from "../../utils/health.ts";
import { unitName } from "../../utils/words.ts";

import type { HealthFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type HealthRowProps = { one: HealthFile; marked: boolean; disabled: boolean; onToggle: () => void };

/**
 * One file something is wrong with: which episode, what it is, and its folder. Pressing it marks it for the buttons below.
 *
 * @example
 * ```tsx
 * <HealthRow one={one} marked={marked.has(one.file.id)} disabled={busy} onToggle={toggle} />
 * ```
 */
export default function HealthRow({ one, marked, disabled, onToggle }: HealthRowProps): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const { id, name, path, bytes } = one.file;
	const unit = one.kind !== null && one.number !== null ? unitName({ kind: one.kind, number: one.number }, t) : t("library.lost.extra");
	const words = problemWords(one, t, locale);
	const Box = marked ? CheckSquareIcon : SquareIcon;

	return (
		<li className="flex items-center gap-1">
			<button
				type="button"
				title={one.problems.map(({ detail }) => detail).find(Boolean) ?? path}
				data-health={id}
				disabled={disabled}
				onClick={onToggle}
				aria-pressed={marked}
				aria-label={[unit, ...words, name, formatSizeBytes(bytes)].join(". ")}
				className={cn(
					FOCUS_RING,
					"flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-foreground/6 disabled:pointer-events-none",
				)}
			>
				<Box aria-hidden weight={marked ? "fill" : "regular"} className={cn("size-5 shrink-0", marked ? "text-primary" : "text-muted-foreground")} />
				<b className="w-20 shrink-0 font-heading text-[15px] tabular-nums">{unit}</b>
				<span className="min-w-0 flex-1">
					<span className="block text-[14px] font-medium text-pretty tabular-nums">{words.join(" · ")}</span>
					<span className="block truncate text-[12.5px] text-muted-foreground">{name}</span>
				</span>
				<span className="shrink-0 text-[13px] text-foreground/80 tabular-nums">{formatSizeBytes(bytes)}</span>
			</button>
			<button
				type="button"
				title={t("series.more.folder")}
				aria-label={`${t("series.more.folder")}: ${name}`}
				onClick={(): void => void revealFiles(path, t("series.file.gone"))}
				className={cn(
					FOCUS_RING,
					"grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				<FolderOpenIcon aria-hidden weight="bold" className="size-4" />
			</button>
		</li>
	);
}
