import { ArrowsClockwiseIcon, TrashIcon } from "@phosphor-icons/react";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import type { Blocklist } from "../../utils/netSettings.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import type { ReactNode } from "react";

import SettingRow from "../SettingRow.tsx";

type BlocklistRowProps = {
	list: Blocklist;
	busy: boolean;
	onToggle: (id: string, enabled: boolean) => void;
	onRefresh: (id: string) => void;
	onRemove: (id: string) => void;
};

/**
 * One installed list: name, range count and source, with enable / refresh / remove.
 *
 * @example
 * ```tsx
 * <BlocklistRow list={list} busy={busy} onToggle={toggle} onRefresh={refresh} onRemove={remove} />
 * ```
 */
export default function BlocklistRow({ list, busy, onToggle, onRefresh, onRemove }: BlocklistRowProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingRow title={list.name} hint={t("settings.network.blocklists.rowMeta", { ranges: list.ranges, src: list.src })}>
			<div className="flex items-center gap-2">
				<Switch
					disabled={busy}
					checked={list.enabled}
					ariaLabel={t("settings.network.blocklists.toggle", { name: list.name })}
					onCheckedChange={(next): void => onToggle(list.id, next)}
				/>
				<Button
					type="button"
					variant="outline"
					size="icon-sm"
					className="rounded-full"
					aria-label={t("settings.network.blocklists.refresh", { name: list.name })}
					disabled={busy}
					onClick={(): void => onRefresh(list.id)}
				>
					<ArrowsClockwiseIcon weight="bold" className="size-3.5" aria-hidden />
				</Button>
				<Button
					type="button"
					variant="outline"
					size="icon-sm"
					className="rounded-full"
					aria-label={t("settings.network.blocklists.remove", { name: list.name })}
					disabled={busy}
					onClick={(): void => onRemove(list.id)}
				>
					<TrashIcon weight="bold" className="size-3.5" aria-hidden />
				</Button>
			</div>
		</SettingRow>
	);
}
