import { addInspectedTorrent, startTorrentAdd, type PendingTorrent } from "@/utils/functions/addTorrent.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import GetConfirmDialog from "@/components/pages/Search/parts/GetConfirmDialog.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, AnimatePresence } from "motion/react";
import { useState, type ReactNode } from "react";

import type { ClipboardMagnet } from "@/api/Desktop/index.ts";

/**
 * Opt-in clipboard magnet card (F106). Listens for `enten:clipboard-magnet`.
 *
 * Add goes through Safety like any other magnet: a report with warnings or skipped files opens the confirm dialog first.
 *
 * @example
 * ```tsx
 * <ClipboardMagnetOffer />
 * ```
 */
export default function ClipboardMagnetOffer(): ReactNode {
	// State
	const [offer, setOffer] = useState<ClipboardMagnet | null>(null);
	const [pending, setPending] = useState<PendingTorrent | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	useTauriEvent<ClipboardMagnet>("enten:clipboard-magnet", (next) => {
		setOffer(next);
		if (pending === null) setError(null);
	});

	// Functions
	async function run(work: () => Promise<void>): Promise<void> {
		setBusy(true);
		setError(null);
		try {
			await work();
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.add.error")));
		} finally {
			setBusy(false);
		}
	}

	function addMagnet(current: ClipboardMagnet): Promise<void> {
		return run(async () => {
			setPending(await startTorrentAdd({ magnet: current.magnet }, mode));
			// A newer magnet may have been copied meanwhile; keep that offer.
			setOffer((latest) => (latest === current ? null : latest));
		});
	}

	function confirmAdd(torrent: PendingTorrent): Promise<void> {
		return run(async () => {
			await addInspectedTorrent(torrent);
			setPending(null);
		});
	}

	function closeConfirm(): void {
		setPending(null);
		setError(null);
	}

	return (
		<>
			<AnimatePresence>
				{offer && pending === null && (
					<m.div
						data-clip-offer
						role="dialog"
						aria-label={t("desktop.clipboard.offerTitle")}
						initial={{ opacity: 0, y: 12 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 8 }}
						transition={{ type: "spring", stiffness: 420, damping: 32 }}
						className="pointer-events-auto fixed right-4 bottom-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-4 shadow-lg"
					>
						<p className="text-sm font-medium text-foreground">{t("desktop.clipboard.offerTitle")}</p>
						<p className="mt-1 truncate text-xs text-muted-foreground">{offer.name || offer.magnet}</p>
						{error && (
							<p role="alert" className="mt-2 text-xs text-destructive">
								{error}
							</p>
						)}
						<div className="mt-3 flex gap-2">
							<Button type="button" size="sm" disabled={busy} onClick={(): void => void addMagnet(offer)}>
								{t("desktop.clipboard.add")}
							</Button>
							<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={(): void => setOffer(null)}>
								{t("desktop.clipboard.dismiss")}
							</Button>
						</div>
					</m.div>
				)}
			</AnimatePresence>
			<GetConfirmDialog
				open={pending !== null}
				title={pending?.name ?? ""}
				report={pending?.report ?? null}
				busy={busy}
				error={error}
				onOpenChange={(open): void => {
					if (!open) closeConfirm();
				}}
				onConfirm={(): void => {
					if (pending) void confirmAdd(pending);
				}}
			/>
		</>
	);
}
