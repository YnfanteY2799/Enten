import { CheckIcon, TrashIcon } from "@phosphor-icons/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { DuplicateFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type DuplicateRowProps = {
	file: DuplicateFile;
	/** "E17", for who cannot see where it stands. */
	unit: string;
	/** It goes to the bin. */
	marked: boolean;
	disabled: boolean;
	onToggle: () => void;
};

/**
 * One file of an episode that is here more than once: what it is, and whether it stays. Pressing it changes that.
 *
 * @example
 * ```tsx
 * <DuplicateRow file={file} unit="E17" marked={marked.has(file.id)} disabled={busy} onToggle={toggle} />
 * ```
 */
export default function DuplicateRow({ file, unit, marked, disabled, onToggle }: DuplicateRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { name, path, bytes, resolution, group, shared, origin } = file;
	const facts = [resolution, group].filter(Boolean).join(" · ");
	const note = shared ? t("library.duplicates.shared") : origin === "import" ? t("library.duplicates.import") : null;

	return (
		<li>
			<button
				type="button"
				title={path}
				disabled={disabled}
				onClick={onToggle}
				aria-pressed={marked}
				data-duplicate-file={file.id}
				aria-label={[t("library.duplicates.file", { unit, name }), facts, formatSizeBytes(bytes), note].filter(Boolean).join(". ")}
				className={cn(
					FOCUS_RING,
					"flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-foreground/6 disabled:pointer-events-none",
					marked && "bg-destructive/8 hover:bg-destructive/12",
				)}
			>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2 text-[14px]">
						<b className="truncate font-semibold">{facts || name}</b>
						<span className="shrink-0 text-foreground/80 tabular-nums">{formatSizeBytes(bytes)}</span>
					</span>
					{facts && <span className="block truncate text-[12.5px] text-muted-foreground">{name}</span>}
					{note && <span className="block text-[12.5px] text-pretty text-foreground/80">{note}</span>}
				</span>
				<span className={cn("inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium", marked ? "text-destructive" : "text-muted-foreground")}>
					{marked ? <TrashIcon aria-hidden weight="bold" className="size-4" /> : <CheckIcon aria-hidden weight="bold" className="size-4" />}
					{t(marked ? "library.duplicates.goes" : "library.duplicates.stays")}
				</span>
			</button>
		</li>
	);
}
