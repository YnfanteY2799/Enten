import { ArrowLineUpIcon, CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type SourceSheetQueueProps = {
	/** 1-based place in Search's order. */
	position: number;
	total: number;
	disabled: boolean;
	onAskFirst: () => void;
	onMoveUp: () => void;
	onMoveDown: () => void;
};

/**
 * *In the queue* (sources-page.md §5, item 3): where Search asks this source, with *Ask first*, ↑ and ↓.
 *
 * Why: the list's handle and arrows only show in *My order* with no filter; the sheet moves a source from anywhere.
 *
 * @example
 * ```tsx
 * <SourceSheetQueue position={2} total={5} disabled={false} onAskFirst={first} onMoveUp={up} onMoveDown={down} />
 * ```
 */
export default function SourceSheetQueue({ position, total, disabled, onAskFirst, onMoveUp, onMoveDown }: SourceSheetQueueProps): ReactNode {
	// Hooks
	const t = useT();
	const inOrder = useSettingsSlice("sources").value.searchMode === "ordered";

	// Constants
	const first = position <= 1;
	const last = position >= total;

	return (
		<section className="space-y-2.5" data-test="sheet-queue">
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<div className="text-[14px] font-medium">{t("sources.sheet.queue.title")}</div>
					<p className="text-[12.5px] text-muted-foreground tabular-nums">
						{t("sources.sheet.queue.position", { at: position, of: total })}
						{" · "}
						{inOrder ? t("sources.sheet.queue.hintOrdered") : t("sources.sheet.queue.hintAll")}
					</p>
				</div>
				<div className="flex shrink-0 items-center gap-1">
					<Button type="button" size="sm" variant="outline" disabled={disabled || first} className="rounded-full disabled:opacity-40" onClick={onAskFirst}>
						<ArrowLineUpIcon className="size-3.5" weight="bold" />
						{t("sources.sheet.queue.first")}
					</Button>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						disabled={disabled || first}
						className="size-8 rounded-full p-0 disabled:opacity-40"
						aria-label={t("sources.sheet.queue.up")}
						onClick={onMoveUp}
					>
						<CaretUpIcon className="size-4" weight="bold" />
					</Button>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						disabled={disabled || last}
						className="size-8 rounded-full p-0 disabled:opacity-40"
						aria-label={t("sources.sheet.queue.down")}
						onClick={onMoveDown}
					>
						<CaretDownIcon className="size-4" weight="bold" />
					</Button>
				</div>
			</div>
		</section>
	);
}
