import { ArrowsClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Blocklist } from "@/api/Network/index.ts";
import type { ReactNode } from "react";

import SettingRow from "@/components/ui/settings/SettingRow.tsx";

type BlocklistRowProps = {
	list: Blocklist;
	/** One of the lists is being changed, so none takes another change. */
	busy: boolean;
	/** This one is being fetched again. */
	refreshing: boolean;
	onToggle: (id: string, enabled: boolean) => void;
	onRefresh: (id: string) => void;
	onRemove: (id: string) => void;
};

/**
 * One installed list: name, range count and source, with enable / refresh / remove.
 *
 * @example
 * ```tsx
 * <BlocklistRow list={list} busy={busy} refreshing={false} onToggle={toggle} onRefresh={refresh} onRemove={remove} />
 * ```
 */
export default function BlocklistRow({ list, busy, refreshing, onToggle, onRefresh, onRemove }: BlocklistRowProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingRow title={list.name} hint={t("settings.network.blocklists.rowMeta", { ranges: list.ranges, src: list.src })}>
			<div className="flex items-center gap-2">
				<Switch
					disabled={busy}
					checked={list.enabled}
					onCheckedChange={(next): void => onToggle(list.id, next)}
					ariaLabel={t("settings.network.blocklists.toggle", { name: list.name })}
				/>
				<Button
					type="button"
					size="icon-sm"
					disabled={busy}
					variant="outline"
					className="rounded-full"
					onClick={(): void => onRefresh(list.id)}
					aria-label={t("settings.network.blocklists.refresh", { name: list.name })}
				>
					<RefreshIcon icon={ArrowsClockwiseIcon} busy={refreshing} />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					disabled={busy}
					variant="outline"
					className="rounded-full"
					onClick={(): void => onRemove(list.id)}
					aria-label={t("settings.network.blocklists.remove", { name: list.name })}
				>
					<TrashIcon weight="bold" className="size-3.5" aria-hidden />
				</Button>
			</div>
		</SettingRow>
	);
}
