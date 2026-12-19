import { torrentAdd, torrentInspect, torrentList, torrentPause, torrentRemove, torrentResume, torrentSetFiles, type Torrent } from "@/api/Torrents/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { useSettingsSlice } from "@/components/pages/Settings/utils/netSettings.ts";
import { safetyEvaluate, type SafetyReport } from "@/api/Safety/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { open } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";
import { useSearchParams } from "react-router";

import {
	canPause,
	canResume,
	liveState,
	tabCounts,
	ipcMessage,
	DEMO_STATS,
	DEMO_TORRENTS,
	filterTorrents,
	badgeFromReport,
	parseDownloadsTab,
	aggregateUploadBps,
	selectedFileIndexes,
	aggregateDownloadBps,
	type DownloadsTab,
	type SafetyBadge,
} from "./utils/index.ts";

import GetConfirmDialog from "@/components/pages/Search/parts/GetConfirmDialog.tsx";
import DownloadsSettingsSheet from "./parts/DownloadsSettingsSheet.tsx";
import DownloadDetailSheet from "./parts/DownloadDetailSheet.tsx";
import DownloadsAlerts from "./parts/DownloadsAlerts.tsx";
import DownloadsHeader from "./parts/DownloadsHeader.tsx";
import AddMagnetDialog from "./parts/AddMagnetDialog.tsx";
import QbImportDialog from "./parts/QbImportDialog.tsx";
import DownloadsHero from "./parts/DownloadsHero.tsx";
import DownloadsList from "./parts/DownloadsList.tsx";
import DownloadsTabs from "./parts/DownloadsTabs.tsx";
import StalledOffers from "./parts/StalledOffers.tsx";

type VpnGuardEvent = { up: boolean; iface: string; holding: boolean };
type DiskGuardEvent = { freeGb: number; reserveGb: number; waiting: Array<number> };

type PendingAdd = {
	magnet?: string;
	torrentPath?: string;
	name: string;
	report: SafetyReport;
};

/**
 * Downloads: mode-scoped queue, live stats, detail sheet, Add magnet / .torrent.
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
	const [vpnHolding, setVpnHolding] = useState<boolean>(false);
	const [vpnIface, setVpnIface] = useState<string>("");
	const [diskWaiting, setDiskWaiting] = useState<number>(0);
	const [diskFreeGb, setDiskFreeGb] = useState<number | null>(null);
	const [diskReserveGb, setDiskReserveGb] = useState<number | null>(null);
	const [selectedId, setSelectedId] = useState<number | null>(null);
	const [busyId, setBusyId] = useState<number | null>(null);
	const [detailError, setDetailError] = useState<string | null>(null);
	const [addBusy, setAddBusy] = useState<boolean>(false);
	const [addError, setAddError] = useState<string | null>(null);
	const [pendingAdd, setPendingAdd] = useState<PendingAdd | null>(null);
	const [reports, setReports] = useState<Record<string, SafetyReport>>({});

	// Hooks
	const { mode } = useLayout();
	const t = useT();
	const queryClient = useQueryClient();
	const [searchParams, setSearchParams] = useSearchParams();
	const { value: desktop } = useSettingsSlice("desktop");
	const { value: bandwidth } = useSettingsSlice("bandwidth");
	const { value: folders } = useSettingsSlice("folders");
	const storeStats = useTransfersStore((s) => s.stats);
	useAmbientFocus(null, "calm");

	const tab = parseDownloadsTab(searchParams.get("tab"));
	const detailId = Number(searchParams.get("t"));
	const detailOpen = Number.isFinite(detailId) && detailId > 0;
	const magnetOpen = searchParams.get("magnet") === "1";
	const settingsOpen = searchParams.get("settings") === "1";
	const settingsGroup = searchParams.get("group");
	const stalledFocus = searchParams.get("stalled") === "1";
	const qbOpen = searchParams.get("qb") === "1";

	const listQuery = useQuery({
		queryKey: ["torrent-list", mode],
		queryFn: async (): Promise<Array<Torrent>> => {
			if (!isTauriRuntime()) return DEMO_TORRENTS;
			return torrentList(mode);
		},
	});

	// Memoized Constants
	const torrents = useMemo((): Array<Torrent> => listQuery.data ?? (isTauriRuntime() ? [] : DEMO_TORRENTS), [listQuery.data]);
	const knownHashes = useMemo(() => torrents.map((row) => row.infohash), [torrents]);
	const stats = isTauriRuntime() ? storeStats : DEMO_STATS;
	const filtered = useMemo(() => filterTorrents(torrents, stats, tab), [torrents, stats, tab]);
	const counts = useMemo(() => tabCounts(torrents, stats), [torrents, stats]);
	const downloadBps = useMemo(() => aggregateDownloadBps(stats), [stats]);
	const uploadBps = useMemo(() => aggregateUploadBps(stats), [stats]);
	const activeCount = counts.downloading;
	const scanningCount = useMemo(() => torrents.filter((row) => liveState(row, stats[row.id]) === "scanning").length, [torrents, stats]);
	const folderLabel = shortFolderLabel(mode === "manga" ? folders.manga : folders.anime);
	const scheduleAccent =
		bandwidth.override && typeof bandwidth.override === "object" && typeof bandwidth.override.until === "number" && bandwidth.override.until > Date.now()
			? t("downloads.controls.overrideActive", {
					until: new Date(bandwidth.override.until).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
				})
			: bandwidth.scheduleEnabled === false
				? t("downloads.controls.scheduleOff")
				: t("downloads.controls.scheduleOn");
	const detailTorrent = detailOpen ? (torrents.find((row) => row.id === detailId) ?? null) : null;
	const detailStats = detailTorrent ? stats[detailTorrent.id] : undefined;
	const detailReport = detailTorrent ? (reports[detailTorrent.infohash] ?? null) : null;

	const badges = useMemo((): Record<number, SafetyBadge> => {
		const out: Record<number, SafetyBadge> = {};
		for (const torrent of torrents) {
			out[torrent.id] = badgeFromReport(reports[torrent.infohash]);
		}
		return out;
	}, [torrents, reports]);

	const onTorrentEvent = useEffectEvent((): void => {
		void queryClient.invalidateQueries({ queryKey: ["torrent-list", mode] });
	});

	const onSafetyStatus = useEffectEvent((report: SafetyReport): void => {
		setReports((prev) => ({ ...prev, [report.infohash]: report }));
	});

	// Effects
	useEffect(() => {
		let cancelled = false;
		const unsubs: Array<() => void> = [];
		void listen<VpnGuardEvent>("enten:vpn-guard", (event) => {
			if (cancelled) return;
			setVpnHolding(event.payload.holding);
			setVpnIface(event.payload.iface);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		void listen<DiskGuardEvent>("enten:disk-guard", (event) => {
			if (cancelled) return;
			setDiskWaiting(event.payload.waiting.length);
			setDiskFreeGb(event.payload.freeGb);
			setDiskReserveGb(event.payload.reserveGb);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		return (): void => {
			cancelled = true;
			for (const unsub of unsubs) unsub();
		};
	}, []);

	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		const unsubs: Array<() => void> = [];
		void listen("enten:torrent-event", () => {
			onTorrentEvent();
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		void listen<SafetyReport>("enten:safety-status", (event) => {
			onSafetyStatus(event.payload);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		return (): void => {
			cancelled = true;
			for (const unsub of unsubs) unsub();
		};
	}, []);

	// Functions
	function refreshList(): void {
		void queryClient.invalidateQueries({ queryKey: ["torrent-list", mode] });
	}

	function applySafetyReport(report: SafetyReport): void {
		setReports((prev) => ({ ...prev, [report.infohash]: report }));
	}

	function setTab(next: DownloadsTab): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next === "all") params.delete("tab");
				else params.set("tab", next);
				return params;
			},
			{ replace: true },
		);
	}

	function setMagnetOpen(openMagnet: boolean): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (openMagnet) params.set("magnet", "1");
				else params.delete("magnet");
				return params;
			},
			{ replace: true },
		);
		if (!openMagnet) setAddError(null);
	}

	function setQbOpen(next: boolean): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next) params.set("qb", "1");
				else params.delete("qb");
				return params;
			},
			{ replace: true },
		);
	}

	function setSettingsOpen(next: boolean): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (next) params.set("settings", "1");
				else {
					params.delete("settings");
					params.delete("group");
				}
				return params;
			},
			{ replace: true },
		);
	}

	function setDetailId(id: number | null): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (id === null) params.delete("t");
				else params.set("t", String(id));
				return params;
			},
			{ replace: true },
		);
		setDetailError(null);
	}

	async function runPause(id: number): Promise<void> {
		if (!isTauriRuntime()) return;
		setBusyId(id);
		try {
			await torrentPause(id);
			refreshList();
		} catch (cause) {
			setDetailError(ipcMessage(cause, t("downloads.error.action")));
		} finally {
			setBusyId(null);
		}
	}

	async function runResume(id: number): Promise<void> {
		if (!isTauriRuntime()) return;
		setBusyId(id);
		try {
			await torrentResume(id);
			refreshList();
		} catch (cause) {
			setDetailError(ipcMessage(cause, t("downloads.error.action")));
		} finally {
			setBusyId(null);
		}
	}

	async function runRemove(id: number): Promise<void> {
		if (!isTauriRuntime()) {
			setDetailId(null);
			return;
		}
		setBusyId(id);
		try {
			await torrentRemove(id, false);
			if (selectedId === id) setSelectedId(null);
			if (detailId === id) setDetailId(null);
			refreshList();
		} catch (cause) {
			setDetailError(ipcMessage(cause, t("downloads.error.action")));
		} finally {
			setBusyId(null);
		}
	}

	async function runToggleFile(index: number, selected: boolean): Promise<void> {
		if (!detailTorrent || !isTauriRuntime()) return;
		const next = detailTorrent.files.map((file) => (file.index === index ? { ...file, selected } : file));
		const selectedIndexes = next.filter((file) => file.selected).map((file) => file.index);
		setBusyId(detailTorrent.id);
		try {
			await torrentSetFiles(detailTorrent.id, selectedIndexes);
			refreshList();
		} catch (cause) {
			setDetailError(ipcMessage(cause, t("downloads.error.action")));
		} finally {
			setBusyId(null);
		}
	}

	async function beginAdd(args: { magnet?: string; torrentPath?: string }): Promise<void> {
		setAddBusy(true);
		setAddError(null);
		try {
			if (!isTauriRuntime()) {
				setMagnetOpen(false);
				return;
			}
			const metadata = await torrentInspect(args);
			const report = await safetyEvaluate(metadata, mode);
			applySafetyReport(report);
			const needsConfirm =
				report.blocked ||
				report.warnings.length > 0 ||
				report.files.some((file) => !file.selected || file.decision === "deselect" || file.decision === "block");
			if (needsConfirm) {
				setPendingAdd({ ...args, name: metadata.name, report });
				setMagnetOpen(false);
				return;
			}
			await torrentAdd({ ...args, fileIndexes: selectedFileIndexes(report) });
			setMagnetOpen(false);
			refreshList();
		} catch (cause) {
			setAddError(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setAddBusy(false);
		}
	}

	async function confirmPendingAdd(): Promise<void> {
		if (!pendingAdd || pendingAdd.report.blocked) return;
		setAddBusy(true);
		setAddError(null);
		try {
			await torrentAdd({
				magnet: pendingAdd.magnet,
				torrentPath: pendingAdd.torrentPath,
				fileIndexes: selectedFileIndexes(pendingAdd.report),
			});
			setPendingAdd(null);
			setMagnetOpen(false);
			refreshList();
		} catch (cause) {
			setAddError(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setAddBusy(false);
		}
	}

	async function browseTorrent(): Promise<void> {
		if (!isTauriRuntime()) {
			setAddError(t("downloads.add.needTauri"));
			return;
		}
		const picked = await open({
			multiple: false,
			filters: [{ name: "Torrent", extensions: ["torrent"] }],
		});
		if (typeof picked !== "string" || !picked) return;
		await beginAdd({ torrentPath: picked });
	}

	const onQueueKey = useEffectEvent((event: KeyboardEvent): void => {
		const target = event.target;
		if (target instanceof HTMLElement) {
			const tag = target.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable) return;
		}
		if (filtered.length === 0) return;

		if (event.key === "j" || event.key === "J") {
			event.preventDefault();
			setSelectedId((prev) => {
				const index = filtered.findIndex((row) => row.id === prev);
				const next = index < 0 ? 0 : Math.min(filtered.length - 1, index + 1);
				return filtered[next]?.id ?? null;
			});
			return;
		}
		if (event.key === "k" || event.key === "K") {
			event.preventDefault();
			setSelectedId((prev) => {
				const index = filtered.findIndex((row) => row.id === prev);
				const next = index < 0 ? filtered.length - 1 : Math.max(0, index - 1);
				return filtered[next]?.id ?? null;
			});
			return;
		}
		if (event.key === " " || event.code === "Space") {
			const id = selectedId ?? filtered[0]?.id;
			if (id === undefined) return;
			event.preventDefault();
			const row = torrents.find((item) => item.id === id);
			if (!row) return;
			const state = liveState(row, stats[row.id]);
			if (canPause(state)) void runPause(id);
			else if (canResume(state)) void runResume(id);
		}
	});

	// Effects — keyboard (after handlers so Space can pause/resume)
	useEffect(() => {
		window.addEventListener("keydown", onQueueKey);
		return (): void => window.removeEventListener("keydown", onQueueKey);
	}, []);

	// Constants
	const whenDoneArmed = desktop.whenDone !== "none";

	return (
		<PageShell>
			<PageShell.Item>
				<DownloadsHeader mode={mode} onAdd={(): void => setMagnetOpen(true)} />
			</PageShell.Item>
			<PageShell.Item>
				<DownloadsAlerts
					whenDoneArmed={whenDoneArmed}
					whenDoneLabel={t(`settings.general.whenDone.${desktop.whenDone}`)}
					vpnHolding={vpnHolding}
					vpnIface={vpnIface}
					diskWaiting={diskWaiting}
					diskFreeGb={diskFreeGb}
					diskReserveGb={diskReserveGb}
				/>
				<StalledOffers focus={stalledFocus} torrents={torrents} />
			</PageShell.Item>
			<PageShell.Item>
				<DownloadsHero
					downloadBps={downloadBps}
					uploadBps={uploadBps}
					activeCount={activeCount}
					scanningCount={scanningCount}
					diskFreeGb={diskFreeGb}
					folderLabel={folderLabel}
					scheduleAccent={scheduleAccent}
					onOpenSettings={(): void => setSettingsOpen(true)}
				/>
			</PageShell.Item>
			<PageShell.Item>
				<DownloadsTabs tab={tab} counts={counts} onTabChange={setTab}>
					<DownloadsList
						items={filtered}
						stats={stats}
						badges={badges}
						selectedId={selectedId}
						busyId={busyId}
						onSelect={setSelectedId}
						onOpen={setDetailId}
						onPause={(id): void => {
							void runPause(id);
						}}
						onResume={(id): void => {
							void runResume(id);
						}}
						onRemove={(id): void => {
							void runRemove(id);
						}}
					/>
				</DownloadsTabs>
			</PageShell.Item>
			<DownloadsSettingsSheet open={settingsOpen} group={settingsGroup} onOpenChange={setSettingsOpen} />
			<DownloadDetailSheet
				torrent={detailTorrent}
				stats={detailStats}
				report={detailReport}
				busy={busyId === detailTorrent?.id}
				error={detailError}
				onOpenChange={(open): void => {
					if (!open) setDetailId(null);
				}}
				onToggleFile={(index, selected): void => {
					void runToggleFile(index, selected);
				}}
				onPause={(): void => {
					if (detailTorrent) void runPause(detailTorrent.id);
				}}
				onResume={(): void => {
					if (detailTorrent) void runResume(detailTorrent.id);
				}}
				onRemove={(): void => {
					if (detailTorrent) void runRemove(detailTorrent.id);
				}}
			/>
			<AddMagnetDialog
				open={magnetOpen}
				busy={addBusy}
				error={addError}
				onOpenChange={setMagnetOpen}
				onSubmitMagnet={(magnet): void => {
					void beginAdd({ magnet });
				}}
				onBrowseTorrent={(): void => {
					void browseTorrent();
				}}
				onDropTorrentPath={(path): void => {
					void beginAdd({ torrentPath: path });
				}}
			/>
			<QbImportDialog open={qbOpen} knownHashes={knownHashes} onOpenChange={setQbOpen} onImported={refreshList} />
			<GetConfirmDialog
				open={pendingAdd !== null}
				title={pendingAdd?.name ?? ""}
				report={pendingAdd?.report ?? null}
				busy={addBusy}
				error={addError}
				onOpenChange={(open): void => {
					if (!open) setPendingAdd(null);
				}}
				onConfirm={(): void => {
					void confirmPendingAdd();
				}}
			/>
		</PageShell>
	);
}

/** Short library path for hero prose (`~/Anime`, last two segments, or null when unset). */
function shortFolderLabel(path: string): string | null {
	const trimmed = path.trim();
	if (!trimmed) return null;
	const parts = trimmed.replace(/\\/g, "/").split("/").filter(Boolean);
	if (parts.length === 0) return null;
	if (parts.length === 1) return parts[0] ?? null;
	const home = parts[0]?.toLowerCase() === "users" || parts[0]?.toLowerCase() === "home";
	if (home && parts.length >= 3) return `~/${parts[parts.length - 1]}`;
	return parts.slice(-2).join("/");
}
