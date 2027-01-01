import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type InstalledBulkBarProps = {
	/** The sources that are picked, at least one. */
	ids: ReadonlyArray<string>;
	onAll: () => void;
	onNone: () => void;
	onEnable?: (ids: ReadonlyArray<string>, enabled: boolean) => void;
	onCheck?: (ids: ReadonlyArray<string>) => void;
	onRemove?: (ids: ReadonlyArray<string>) => void;
	/** F87: offered when exactly one source is selected. */
	onMoveTitles?: (id: string) => void;
};

/**
 * What can be done with all the picked sources at once. It stays at the bottom of the window.
 *
 * @example
 * ```tsx
 * <InstalledBulkBar ids={selectedIds} onAll={selectAll} onNone={clear} onEnable={enable} onCheck={check} onRemove={remove} />
 * ```
 */
export default function InstalledBulkBar({ ids, onAll, onNone, onEnable, onCheck, onRemove, onMoveTitles }: InstalledBulkBarProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card/95 px-3 py-2.5 shadow-lg backdrop-blur">
			<span className="me-1 text-[14px] font-medium">{t("sources.bulk.selected", { n: ids.length })}</span>
			<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={onAll}>
				{t("sources.bulk.all")}
			</Button>
			<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={onNone}>
				{t("sources.bulk.none")}
			</Button>
			<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onEnable?.(ids, true)}>
				{t("sources.bulk.turnOn")}
			</Button>
			<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onEnable?.(ids, false)}>
				{t("sources.bulk.rest")}
			</Button>
			<Button type="button" size="sm" variant="outline" className="rounded-full" onClick={(): void => onCheck?.(ids)}>
				{t("sources.bulk.check")}
			</Button>
			{onMoveTitles && ids.length === 1 && ids[0] !== undefined && (
				<Button
					type="button"
					size="sm"
					variant="outline"
					className="rounded-full"
					onClick={(): void => {
						if (ids[0] !== undefined) onMoveTitles(ids[0]);
					}}
				>
					{t("sources.move.open")}
				</Button>
			)}
			<Button
				type="button"
				size="sm"
				variant="ghost"
				className="rounded-full text-destructive"
				onClick={(): void => {
					onRemove?.(ids);
					onNone();
				}}
			>
				{t("sources.bulk.remove")}
			</Button>
		</div>
	);
}
