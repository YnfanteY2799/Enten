import { useLayout } from "@/utils/hooks/useLayout.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import useTorrentAdd from "@/utils/hooks/useTorrentAdd.ts";
import FormError from "@/components/ui/FormError.tsx";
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

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const torrent = useTorrentAdd(mode);
	useTauriEvent<ClipboardMagnet>("enten:clipboard-magnet", (next) => {
		setOffer(next);
		torrent.setError(null);
	});

	// Functions
	async function addMagnet(current: ClipboardMagnet): Promise<void> {
		const outcome = await torrent.begin({ magnet: current.magnet });
		// A newer magnet may have been copied meanwhile; keep that offer.
		if (outcome.kind !== "failed") setOffer((latest) => (latest === current ? null : latest));
	}

	return (
		<>
			<AnimatePresence>
				{offer && torrent.pending === null && (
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
						<FormError className="mt-2 text-xs">{torrent.error}</FormError>
						<div className="mt-3 flex gap-2">
							<Button type="button" size="sm" disabled={torrent.busy} onClick={(): void => void addMagnet(offer)}>
								{t("desktop.clipboard.add")}
							</Button>
							<Button type="button" size="sm" variant="ghost" disabled={torrent.busy} onClick={(): void => setOffer(null)}>
								{t("desktop.clipboard.dismiss")}
							</Button>
						</div>
					</m.div>
				)}
			</AnimatePresence>
			<GetConfirmDialog
				open={torrent.pending !== null}
				title={torrent.pending?.name ?? ""}
				report={torrent.pending?.report ?? null}
				busy={torrent.busy}
				error={torrent.confirmError}
				onOpenChange={(open): void => {
					if (!open) torrent.cancelPending();
				}}
				onConfirm={(): void => void torrent.confirm()}
			/>
		</>
	);
}
