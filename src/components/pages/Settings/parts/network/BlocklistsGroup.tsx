import { ipcErrorMessage, useSettingsSlice, type Blocklist, type BlocklistStats } from "../../utils/netSettings.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { invoke } from "@tauri-apps/api/core";
import { cn } from "@/utils/functions/helpers.ts";

import { FIELD_CLASS } from "../../utils/index.ts";
import SettingGroupTitle from "../SettingGroupTitle.tsx";
import BlocklistRow from "./BlocklistRow.tsx";
import SettingRow from "../SettingRow.tsx";

const NO_STATS: BlocklistStats = { ranges: 0, blockedSession: 0 };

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
	const [lists, setLists] = useState<Array<Blocklist>>([]);
	const [stats, setStats] = useState<BlocklistStats>(NO_STATS);
	const [url, setUrl] = useState<string>("");
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string>("");

	// Hooks
	const t = useT();
	const { value: prefs, ready, patch } = useSettingsSlice("network.blocklists");

	// Memoized Functions
	const reload = useCallback(async (): Promise<void> => {
		try {
			const [nextLists, nextStats] = await Promise.all([invoke<Array<Blocklist>>("blocklist_list"), invoke<BlocklistStats>("blocklist_stats")]);
			setLists(nextLists);
			setStats(nextStats);
		} catch {
			/* browser preview or backend unavailable: keep the empty state */
		}
	}, []);

	// Functions
	/** Runs one mutation with the busy lock, surfaces its error, then re-reads lists + counts either way. */
	async function run(action: () => Promise<unknown>): Promise<void> {
		setBusy(true);
		setError("");
		try {
			await action();
		} catch (failure) {
			setError(ipcErrorMessage(failure) || t("settings.network.blocklists.error"));
		}
		await reload();
		setBusy(false);
	}

	function addList(): void {
		const src = url.trim();
		if (src === "") return;
		void run(async () => {
			await invoke("blocklist_add", { src, kind: "url" });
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

			<SettingRow title={t("settings.network.blocklists.enabled")} hint={t("settings.network.blocklists.enabledHint")}>
				<Switch
					disabled={!ready}
					checked={prefs.enabled}
					ariaLabel={t("settings.network.blocklists.enabled")}
					onCheckedChange={(next): void => patch({ enabled: next })}
				/>
			</SettingRow>

			<SettingRow
				title={t("settings.network.blocklists.stats")}
				hint={t("settings.network.blocklists.statsHint", { ranges: stats.ranges, blocked: stats.blockedSession })}
			>
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="rounded-full"
					disabled={busy || lists.length === 0}
					onClick={(): void => void run(() => invoke("blocklist_refresh", {}))}
				>
					{t("settings.network.blocklists.refreshAll")}
				</Button>
			</SettingRow>

			{lists.map((list) => (
				<BlocklistRow
					key={list.id}
					list={list}
					busy={busy}
					onToggle={(id, enabled): void => void run(() => invoke("blocklist_toggle", { id, enabled }))}
					onRefresh={(id): void => void run(() => invoke("blocklist_refresh", { id }))}
					onRemove={(id): void => void run(() => invoke("blocklist_remove", { id }))}
				/>
			))}

			<SettingRow title={t("settings.network.blocklists.add")} hint={error || t("settings.network.blocklists.addHint")}>
				<div className="flex items-center gap-2">
					<input
						type="url"
						aria-label={t("settings.network.blocklists.add")}
						placeholder="https://"
						value={url}
						disabled={busy}
						autoComplete="off"
						spellCheck={false}
						className={cn(FIELD_CLASS, "w-56")}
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
