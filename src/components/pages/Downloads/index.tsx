import { addCounts, parseDownloadsTab, type DownloadsTab } from "./utils/index.ts";
import useDownloadsQueue from "./utils/useDownloadsQueue.ts";
import useRowCommands from "./utils/useRowCommands.ts";
import useTorrentActions from "./utils/useTorrentActions.ts";
import useDirectCommands from "./utils/useDirectCommands.ts";
import useDirectQueue from "./utils/useDirectQueue.ts";
import useQueueGuards from "./utils/useQueueGuards.ts";
import useAddTorrent from "./utils/useAddTorrent.ts";
import useQueueKeys from "./utils/useQueueKeys.ts";
import useCompactDownloads from "./utils/useCompactDownloads.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { cn } from "@/utils/functions/helpers.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";

import FormError from "@/components/ui/FormError.tsx";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import DownloadsSettingsSheet from "./parts/DownloadsSettingsSheet.tsx";
import DownloadPanels from "./parts/DownloadPanels.tsx";
import DownloadsAlerts from "./parts/DownloadsAlerts.tsx";
import DownloadsHeader from "./parts/DownloadsHeader.tsx";
import AddMagnetDialog from "./parts/AddMagnetDialog.tsx";
import QbImportDialog from "./parts/QbImportDialog.tsx";
import DownloadsHero from "./parts/DownloadsHero.tsx";
import DownloadsBar from "./parts/DownloadsBar.tsx";
import DownloadsEmpty from "./parts/DownloadsEmpty.tsx";
import DownloadsList from "./parts/DownloadsList.tsx";
import DownloadsTabs from "./parts/DownloadsTabs.tsx";
import DirectSection from "./parts/DirectSection.tsx";
import StalledOffers from "./parts/StalledOffers.tsx";

/**
 * Downloads: the torrents of one mode, the files that come straight from a host next to them, and everything you can do with either.
 *
 * Trap: stats come from `transfersStore` (1 Hz); the list is a mode-scoped `torrentList` query.
 *
 * @example
 * ```tsx
 * <Route path="/Downloads" element={<DownloadsPage />} />
 * ```
 */
export default function DownloadsPage(): ReactNode {
	// State
	const [selectedId, setSelectedId] = useState<number | null>(null);
	const [removingId, setRemovingId] = useState<number | null>(null);
	/** Series whose rows are folded away, by section key. */
	const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const { vpn, disk } = useQueueGuards();
	const [searchParams, patchParams] = useUrlParams();
	const compact = useCompactDownloads();
	const { value: desktop } = useSettingsSlice("desktop");
	const { value: folders } = useSettingsSlice("folders");
	const { value: downloads, patch: patchDownloads } = useUndoableSlice("downloads", true);
	useAmbientFocus(null, "calm");

	// Constants
	const tab = parseDownloadsTab(searchParams.get("tab"));
	const detailId = Number(searchParams.get("t"));

	// Dependant Hooks
	const queue = useDownloadsQueue({ mode, tab, grouped: downloads.groupBySeries });
	const direct = useDirectQueue({ mode, tab });
	const directCommands = useDirectCommands(mode, direct);
	const actions = useTorrentActions(mode, queue.refresh);
	const add = useAddTorrent({ mode, onAdded: refreshAll, onReport: queue.applyReport, onClose: (): void => setMagnetOpen(false) });
	const commands = useRowCommands({ queue, actions, onOpen: setDetailId, onSelect: setSelectedId, onRemove: setRemovingId });
	useQueueKeys({
		selectedId,
		stats: queue.stats,
		torrents: queue.torrents,
		onOpen: commands.open,
		onPause: commands.pause,
		onResume: commands.resume,
		onSelect: setSelectedId,
		items: queue.sections.filter((section) => section.series === null || !closed.has(section.key)).flatMap((section) => section.rows),
	});

	// Constants
	const counts = addCounts(queue.counts, direct.counts);
	// Always there on the first tab. On the others only while it has something in that state.
	const hasDirect = searchParams.get("ddl") !== "0" && (tab === "all" || direct.rows.length > 0);
	const hasList = tab !== "direct" && (tab === "all" || queue.items.length > 0 || !hasDirect);
	const detailOpen = queue.torrents.some((row) => row.id === detailId);

	// Functions
	function refreshAll(): void {
		queue.refresh();
		direct.refresh();
	}

	function openAdd(): void {
		setMagnetOpen(true);
	}

	function setTab(next: DownloadsTab): void {
		patchParams({ tab: next === "all" ? null : next });
	}

	function setMagnetOpen(open: boolean): void {
		patchParams({ magnet: open ? "1" : null });
		if (!open) add.clearError();
	}

	function setQbOpen(open: boolean): void {
		patchParams({ qb: open ? "1" : null });
	}

	function setSettingsOpen(open: boolean): void {
		patchParams(open ? { settings: "1" } : { settings: null, group: null });
	}

	function setDetailId(id: number | null): void {
		patchParams({ t: id === null ? null : String(id) });
		actions.clearError();
	}

	function setSeriesClosed(key: string, isClosed: boolean): void {
		setClosed((prev) => new Set(isClosed ? [...prev, key] : [...prev].filter((other) => other !== key)));
	}

	function removeTorrent(id: number, deleteFiles: boolean, name: string): void {
		actions.remove(id, deleteFiles, name);
		if (selectedId === id) setSelectedId(null);
		if (detailId === id) setDetailId(null);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<DownloadsHeader mode={mode} onAdd={openAdd} />
			</PageShell.Item>
			<PageShell.Item>
				<DownloadsAlerts
					whenDoneArmed={desktop.whenDone !== "none"}
					whenDoneLabel={t(`settings.general.whenDone.${desktop.whenDone}`)}
					vpnHolding={vpn?.holding ?? false}
					vpnIface={vpn?.iface ?? ""}
					diskWaiting={disk?.waiting.length ?? 0}
					diskFreeGb={disk?.freeGb ?? null}
					diskReserveGb={disk?.reserveGb ?? null}
				/>
				<StalledOffers focus={searchParams.get("stalled") === "1"} torrents={queue.torrents} />
			</PageShell.Item>
			<PageShell.Item>
				{compact ? (
					<DownloadsBar quarantineCount={counts.quarantine} onOpenSettings={(): void => setSettingsOpen(true)} />
				) : (
					<DownloadsHero
						activeCount={counts.downloading}
						queuedCount={counts.queued}
						quarantineCount={counts.quarantine}
						diskFreeGb={disk?.freeGb ?? null}
						folder={folders[mode]}
						onOpenSettings={(): void => setSettingsOpen(true)}
					/>
				)}
			</PageShell.Item>
			<PageShell.Item>
				<DownloadsTabs
					tab={tab}
					mode={mode}
					counts={counts}
					boosted={downloads.autoPriorityNext}
					grouped={downloads.groupBySeries}
					onTabChange={setTab}
					onGroupedChange={(groupBySeries): void =>
						patchDownloads({ groupBySeries }, { name: t("downloads.group.toggle"), value: t(groupBySeries ? "undo.on" : "undo.off") })
					}
					onBoostedChange={(autoPriorityNext): void =>
						patchDownloads({ autoPriorityNext }, { name: t("downloads.boost.toggle"), value: t(autoPriorityNext ? "undo.on" : "undo.off") })
					}
				>
					{!detailOpen && <FormError className="mb-3">{actions.error}</FormError>}
					<div className="@container">
						<div className={cn("grid gap-x-10 gap-y-9", hasList && hasDirect && "@min-[66rem]:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]")}>
							{hasList && (
								<DownloadsList
									tab={tab}
									mode={mode}
									queue={queue}
									onAdd={openAdd}
									closed={closed}
									commands={commands}
									selectedId={selectedId}
									busyId={actions.busyId}
									onClosedChange={setSeriesClosed}
								/>
							)}
							{hasDirect && <DirectSection queue={direct} commands={directCommands} onAdd={openAdd} />}
							{!hasList && !hasDirect && <DownloadsEmpty tab={tab} mode={mode} onAdd={openAdd} />}
						</div>
					</div>
				</DownloadsTabs>
			</PageShell.Item>
			<DownloadsSettingsSheet compact={compact} open={searchParams.get("settings") === "1"} group={searchParams.get("group")} onOpenChange={setSettingsOpen} />
			<DownloadPanels
				queue={queue}
				actions={actions}
				detailId={detailId}
				commands={commands}
				removingId={removingId}
				onRemove={removeTorrent}
				onCloseDetail={(): void => setDetailId(null)}
				onCloseRemove={(): void => setRemovingId(null)}
			/>
			<AddMagnetDialog
				open={searchParams.get("magnet") === "1"}
				busy={add.busy}
				error={add.error}
				onOpenChange={setMagnetOpen}
				onSubmitLink={(link): void => {
					void add.begin(/^https?:\/\//i.test(link) ? { url: link } : { magnet: link });
				}}
				onBrowseTorrent={(): void => {
					void add.browse();
				}}
				onDropTorrentPath={(path): void => {
					void add.begin({ torrentPath: path });
				}}
			/>
			<QbImportDialog open={searchParams.get("qb") === "1"} knownHashes={queue.knownHashes} onOpenChange={setQbOpen} onImported={queue.refresh} />
			<GetConfirmDialog
				open={add.pending !== null}
				title={add.pending?.name ?? ""}
				report={add.pending?.report ?? null}
				busy={add.busy}
				error={add.confirmError}
				onOpenChange={(open): void => {
					if (!open) add.cancelPending();
				}}
				onConfirm={(): void => {
					void add.confirm();
				}}
			/>
		</PageShell>
	);
}
