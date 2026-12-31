import { blocklistAdd, blocklistList, blocklistRefresh, blocklistRemove, blocklistStats, blocklistToggle } from "@/api/Network/index.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import type { Blocklist, BlocklistStats } from "@/api/Network/index.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { cn, ipcMessage } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { useHiddenKeys } from "@/stores/undoStore.ts";
import BlocklistRow from "./BlocklistRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

const NO_STATS: BlocklistStats = { ranges: 0, blockedSession: 0 };
/** Every list is being fetched again. */
const ALL = "*";

/**
 * Peer blocklists: master switch, loaded / blocked counts, the installed lists and an add-by-URL row.
 *
 * Trap: nothing is fetched until a list is added (no default list ships). A failed add or refresh leaves the old list in place and shows the backend's message.
 *
 * @example
 * ```tsx
 * <BlocklistsGroup />
 * ```
 */
export default function BlocklistsGroup(): ReactNode {
	// State
	const [stats, setStats] = useState<BlocklistStats>(NO_STATS);
	const [lists, setLists] = useState<Array<Blocklist>>([]);
	const [busy, setBusy] = useState<boolean>(false);
	/** The list that is being fetched again, or all of them. */
	const [refreshing, setRefreshing] = useState<string | null>(null);
	const [error, setError] = useState<string>("");
	const [url, setUrl] = useState<string>("");

	// Hooks
	const t = useT();
	const hidden = useHiddenKeys();
	const { value: prefs, ready, patch } = useSettingsSlice("network.blocklists");

	// Memoized Functions
	const reload = useCallback(async (): Promise<void> => {
		try {
			const [nextLists, nextStats] = await Promise.all([blocklistList(), blocklistStats()]);
			setLists(nextLists);
			setStats(nextStats);
		} catch {
			/* browser preview or backend unavailable: keep the empty state */
		}
	}, []);

	// Constants — removed ones wait for their undo toast out of sight.
	const shown = lists.filter((list) => !hidden.has(`blocklist-${list.id}`));

	// Functions
	/** Leaves the list now; the real remove waits for the undo toast to run out (F170). */
	function remove(list: Blocklist): void {
		setError("");
		removeLater({
			key: `blocklist-${list.id}`,
			text: t("undo.removed", { name: list.name || list.src }),
			remove: () => blocklistRemove(list.id),
			forget: async () => {
				setLists((prev) => prev.filter((one) => one.id !== list.id));
				await reload();
			},
			failed: (cause) => ipcMessage(cause, t("settings.network.blocklists.error")),
		});
	}

	/** Runs one mutation with the busy lock, surfaces its error, then re-reads lists + counts either way. */
	async function run(action: () => Promise<unknown>): Promise<void> {
		setBusy(true);
		setError("");
		try {
			await action();
		} catch (failure) {
			setError(ipcMessage(failure, t("settings.network.blocklists.error")));
		}
		await reload();
		setBusy(false);
	}

	/** Without an `id` it is all of them. */
	async function refresh(id?: string): Promise<void> {
		setRefreshing(id ?? ALL);
		await run(() => blocklistRefresh(id));
		setRefreshing(null);
	}

	function addList(): void {
		const src = url.trim();
		if (src === "") return;
		void run(async () => {
			await blocklistAdd(src);
			setUrl("");
		});
	}

	// Effects
	useEffect(() => {
		void reload();
	}, [reload]);

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.blocklists")}</SettingGroupTitle>

			<SwitchRow
				title={t("settings.network.blocklists.enabled")}
				hint={t("settings.network.blocklists.enabledHint")}
				disabled={!ready}
				checked={prefs.enabled}
				onChange={(next): void => patch({ enabled: next })}
			/>

			<SettingRow
				title={t("settings.network.blocklists.stats")}
				hint={t("settings.network.blocklists.statsHint", { ranges: stats.ranges, blocked: stats.blockedSession })}
			>
				<Button size="sm" type="button" variant="outline" className="rounded-full" disabled={busy || shown.length === 0} onClick={(): void => void refresh()}>
					{t("settings.network.blocklists.refreshAll")}
				</Button>
			</SettingRow>

			{shown.map((list) => (
				<BlocklistRow
					list={list}
					busy={busy}
					key={list.id}
					refreshing={refreshing === ALL || refreshing === list.id}
					onRemove={(): void => remove(list)}
					onRefresh={(id): void => void refresh(id)}
					onToggle={(id, enabled): void => void run(() => blocklistToggle(id, enabled))}
				/>
			))}

			<SettingRow title={t("settings.network.blocklists.add")} hint={error || t("settings.network.blocklists.addHint")}>
				<div className="flex items-center gap-2">
					<input
						type="url"
						value={url}
						disabled={busy}
						autoComplete="off"
						spellCheck={false}
						placeholder="https://"
						className={cn(FIELD_CLASS, "w-56")}
						aria-label={t("settings.network.blocklists.add")}
						onChange={(event): void => setUrl(event.target.value)}
						onKeyDown={(event): void => {
							if (event.key === "Enter") addList();
						}}
					/>
					<Button type="button" variant="outline" size="sm" className="rounded-full" disabled={busy || url.trim() === ""} onClick={addList}>
						{t("settings.network.blocklists.addButton")}
					</Button>
				</div>
			</SettingRow>
		</>
	);
}
