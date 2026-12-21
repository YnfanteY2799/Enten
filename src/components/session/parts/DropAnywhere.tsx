import { addInspectedTorrent, startTorrentAdd, type PendingTorrent, type TorrentSource } from "@/utils/functions/addTorrent.ts";
import { dropMessage, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import { dismissToast, showToast } from "@/stores/undoStore.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { TrayArrowDownIcon } from "@phosphor-icons/react";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, AnimatePresence } from "motion/react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router";

// Constants
const MAGNET = /^magnet:\?/i;
/** One notice for drops: a new one takes the old one's place. */
const TOAST = "drop";

/**
 * Drop a .torrent or a magnet anywhere on the window to add it (F171, `intake.dropAnywhere`).
 *
 * The drop goes through Safety like any other add: a report with warnings or skipped files opens the confirm dialog.
 * An open dialog that takes drops (Add magnet) wins over this one. What happened shows in the shared toasts.
 *
 * @example
 * ```tsx
 * <DropAnywhere />
 * ```
 */
export default function DropAnywhere(): ReactNode {
	// State
	const [pending, setPending] = useState<PendingTorrent | null>(null);
	const [confirmError, setConfirmError] = useState<string | null>(null);
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { mode } = useLayout();
	const { value: intake } = useSettingsSlice("intake");
	const dragging = useFileDrop({
		extensions: ["torrent"],
		enabled: intake.dropAnywhere,
		busy,
		onDrop: (path): void => void add({ torrentPath: path }),
		onText: (text): void => {
			if (MAGNET.test(text)) void add({ magnet: text });
			else fail(t("drop.notMagnet"));
		},
		onError: (cause): void => fail(dropMessage(cause, t("drop.wrongTorrent"), t("drop.error"))),
	});

	// Functions
	function fail(text: string): void {
		showToast({ key: TOAST, tone: "error", text });
	}

	function added(): void {
		showToast({ key: TOAST, tone: "done", text: t("drop.added"), action: { label: t("drop.open"), run: () => void navigate("/Downloads") } });
	}

	async function add(source: TorrentSource): Promise<void> {
		if (!isTauriRuntime()) {
			fail(t("downloads.add.needTauri"));
			return;
		}
		setBusy(true);
		showToast({ key: TOAST, tone: "busy", text: t("drop.adding"), seconds: null });
		try {
			const next = await startTorrentAdd(source, mode);
			setConfirmError(null);
			setPending(next);
			if (next) dismissToast(TOAST);
			else added();
		} catch (cause) {
			fail(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setBusy(false);
		}
	}

	async function confirmAdd(torrent: PendingTorrent): Promise<void> {
		setBusy(true);
		setConfirmError(null);
		try {
			await addInspectedTorrent(torrent);
			setPending(null);
			added();
		} catch (cause) {
			setConfirmError(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<AnimatePresence>
				{dragging && (
					<m.div
						data-dropzone
						aria-hidden
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: 0.16 }}
						className="pointer-events-none fixed inset-0 z-70 flex items-center justify-center bg-background/75 p-6 backdrop-blur-sm"
					>
						<m.div
							initial={{ scale: 0.96 }}
							animate={{ scale: 1 }}
							exit={{ scale: 0.98 }}
							transition={{ type: "spring", stiffness: 420, damping: 30 }}
							className="flex w-[min(30rem,100%)] flex-col items-center gap-3 rounded-[28px] border-2 border-dashed border-primary/60 bg-card/90 px-8 py-12 text-center shadow-xl"
						>
							<span className="grid size-14 place-items-center rounded-full bg-primary/12 text-primary">
								<TrayArrowDownIcon size={28} weight="duotone" />
							</span>
							<p className="font-heading text-[22px] leading-tight font-bold tracking-tight text-foreground">
								{t("drop.title")} <span className="ms-1 text-[15px] font-medium text-muted-foreground">落とす</span>
							</p>
							<p className="max-w-88 text-[14px] leading-relaxed text-muted-foreground">{t("drop.body")}</p>
							<p className="mt-1 text-[13px] text-muted-foreground/80">(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧</p>
						</m.div>
					</m.div>
				)}
			</AnimatePresence>
			<GetConfirmDialog
				open={pending !== null}
				title={pending?.name ?? ""}
				report={pending?.report ?? null}
				busy={busy}
				error={confirmError}
				onOpenChange={(open): void => {
					if (!open) setPending(null);
				}}
				onConfirm={(): void => {
					if (pending) void confirmAdd(pending);
				}}
			/>
		</>
	);
}
