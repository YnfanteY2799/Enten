import { GearSixIcon, ListNumbersIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Select from "@/components/ui/Select.tsx";

import type { InstalledSort } from "../utils/index.ts";
import type { ReactNode } from "react";

const SORTS: ReadonlyArray<InstalledSort> = ["order", "name", "health", "speed", "found", "brings"];

type InstalledHeadProps = {
	total: number;
	sort: InstalledSort;
	onSort: (next: InstalledSort) => void;
	/** Search asks them in this order (F84). */
	inOrder: boolean;
	/** The rows can be dragged now. */
	reorderEnabled: boolean;
	selectMode: boolean;
	selectedCount: number;
	onSelectMode: () => void;
	onShare: () => void;
	onSettings: () => void;
};

/**
 * The head of the installed list: what its order means, how it is sorted, and Select, Share and Settings.
 *
 * @example
 * ```tsx
 * <InstalledHead total={6} sort="order" onSort={setSort} inOrder reorderEnabled selectMode={false} selectedCount={0} onSelectMode={toggle} onShare={share} onSettings={openSettings} />
 * ```
 */
export default function InstalledHead(props: InstalledHeadProps): ReactNode {
	// Props
	const { total, sort, onSort, inOrder, reorderEnabled, selectMode, selectedCount, onSelectMode, onShare, onSettings } = props;

	// Hooks
	const t = useT();

	// Functions
	function sortLabel(id: InstalledSort): string {
		switch (id) {
			case "name":
				return t("sources.installed.sort.name");
			case "health":
				return t("sources.installed.sort.health");
			case "speed":
				return t("sources.installed.sort.speed");
			case "found":
				return t("sources.installed.sort.found");
			case "brings":
				return t("sources.installed.sort.brings");
			default:
				return t("sources.installed.sort.order");
		}
	}

	return (
		<div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border/60 px-3 pt-1 pb-4">
			<div className="min-w-0 flex-1 basis-72">
				<SectionTitle id="sources-order" icon={ListNumbersIcon} mark="順番" size="sm">
					{t("sources.installed.title")}
				</SectionTitle>
				<p className="m-0 mt-1.5 ps-12 text-[14px] text-foreground/75">
					{selectMode
						? t("sources.bulk.selected", { n: selectedCount })
						: total > 1 &&
							(reorderEnabled ? t(inOrder ? "sources.installed.reorderHintOrdered" : "sources.installed.reorderHint") : t("sources.installed.reorderLocked"))}
				</p>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<label className="flex items-center gap-2 text-[14px] text-foreground/70">
					{t("sources.installed.sort")}
					<Select size="md" value={sort} onChange={onSort} options={SORTS.map((value) => ({ value, label: sortLabel(value) }))} />
				</label>
				<Button type="button" variant={selectMode ? "default" : "outline"} size="sm" className="h-10 rounded-full px-4 text-[14px]" onClick={onSelectMode}>
					{selectMode ? t("sources.bulk.cancel") : t("sources.installed.select")}
				</Button>
				<Button type="button" variant="outline" size="sm" className="h-10 rounded-full bg-transparent px-4 text-[14px]" onClick={onShare}>
					<ShareNetworkIcon className="size-4" />
					{t("sources.installed.share")}
				</Button>
				<Button
					size="sm"
					type="button"
					variant="outline"
					title={t("sources.installed.settings")}
					aria-label={t("sources.installed.settings")}
					className="size-10 rounded-full bg-transparent p-0"
					onClick={onSettings}
				>
					<GearSixIcon className="size-4.5" />
				</Button>
			</div>
		</div>
	);
}
