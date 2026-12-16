import Button from "@/components/ui/animated/form/button/index.tsx";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { m, AnimatePresence } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";

import type { ClipboardMagnet } from "@/api/Desktop/index.ts";

/**
 * Opt-in clipboard magnet card (F106). Listens for `enten:clipboard-magnet`.
 *
 * @example
 * ```tsx
 * <ClipboardMagnetOffer />
 * ```
 */
export default function ClipboardMagnetOffer(): ReactNode {
	// State
	const [offer, setOffer] = useState<ClipboardMagnet | null>(null);
	const [busy, setBusy] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		const unsubs: Array<() => void> = [];
		void listen<ClipboardMagnet>("enten:clipboard-magnet", (event) => {
			if (!cancelled) setOffer(event.payload);
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		return (): void => {
			cancelled = true;
			for (const unsub of unsubs) unsub();
		};
	}, []);

	if (!offer) return null;

	async function addMagnet(): Promise<void> {
		if (!offer) return;
		setBusy(true);
		try {
			await invoke("torrent_add", { magnet: offer.magnet, torrentPath: null, fileIndexes: null });
			setOffer(null);
		} catch {
			setBusy(false);
		}
	}

	return (
		<AnimatePresence>
			{offer && (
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
					<div className="mt-3 flex gap-2">
						<Button type="button" size="sm" disabled={busy} onClick={() => void addMagnet()}>
							{t("desktop.clipboard.add")}
						</Button>
						<Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOffer(null)}>
							{t("desktop.clipboard.dismiss")}
						</Button>
					</div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
