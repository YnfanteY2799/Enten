import { stalledKeep, stalledList, stalledSwap, type StalledOffer } from "@/api/Stalled/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useEffect, useState, type ReactNode } from "react";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import { TORRENT_LISTS_KEY, type Torrent } from "@/api/Torrents/index.ts";

type StalledOffersProps = {
	focus: boolean;
	torrents: ReadonlyArray<Torrent>;
};

type Fault = { id: number; message: string };

/**
 * Cards for downloads that have sat at 0 seeders with no progress.
 * Swap adds the Safety-checked candidate and pauses this one. Keep waiting hides the card.
 *
 * Trap: offers live in memory. A restart clears them, and `?stalled=1` only focuses a card that is already here.
 *
 * @example
 * ```tsx
 * <StalledOffers focus={searchParams.get("stalled") === "1"} torrents={torrents} />
 * ```
 */
export default function StalledOffers({ focus, torrents }: StalledOffersProps): ReactNode {
	// State
	const [offers, setOffers] = useState<Array<StalledOffer>>([]);
	const [busyId, setBusyId] = useState<number | null>(null);
	const [fault, setFault] = useState<Fault | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	useTauriEvent<StalledOffer>("enten:stalled", (offer) => {
		setOffers((prev) => [...prev.filter((row) => row.torrentId !== offer.torrentId), offer]);
	});

	// Functions
	async function runKeep(id: number): Promise<void> {
		setBusyId(id);
		setFault(null);
		try {
			if (isTauriRuntime()) await stalledKeep(id);
			setOffers((prev) => prev.filter((row) => row.torrentId !== id));
		} catch (cause) {
			setFault({ id, message: ipcMessage(cause, t("downloads.stalled.error")) });
		} finally {
			setBusyId(null);
		}
	}

	async function runSwap(id: number): Promise<void> {
		setBusyId(id);
		setFault(null);
		try {
			if (isTauriRuntime()) await stalledSwap(id);
			setOffers((prev) => prev.filter((row) => row.torrentId !== id));
			void queryClient.invalidateQueries({ queryKey: TORRENT_LISTS_KEY });
		} catch (cause) {
			setFault({ id, message: ipcMessage(cause, t("downloads.stalled.error")) });
		} finally {
			setBusyId(null);
		}
	}

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		void stalledList()
			.then((rows) => {
				if (cancelled) return;
				// An offer that came while the list was read is newer than the list.
				setOffers((prev) => [...rows.filter((row) => !prev.some((offer) => offer.torrentId === row.torrentId)), ...prev]);
			})
			.catch(() => undefined);
		return (): void => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (!focus || offers.length === 0) return;
		const node = document.getElementById("downloads-stalled");
		node?.scrollIntoView({ block: "center" });
		const button = node?.querySelector<HTMLElement>("button");
		(button ?? node)?.focus();
	}, [focus, offers.length]);

	if (offers.length === 0) return null;

	return (
		<section id="downloads-stalled" tabIndex={-1} aria-label={t("downloads.stalled.region")} className="flex flex-col gap-2 outline-none">
			{offers.map((offer) => {
				const torrent = torrents.find((row) => row.id === offer.torrentId);
				const name = torrent?.name || t("downloads.stalled.unnamed", { id: offer.torrentId });
				const candidate = offer.candidate;
				const busy = busyId === offer.torrentId;
				return (
					<div key={offer.torrentId} role="status" className="rounded-2xl border border-border bg-card/90 px-4 py-3">
						<p className="text-[13.5px] text-foreground">{t("downloads.stalled.lead", { name })}</p>
						{candidate ? (
							<p className="mt-1 text-[13px] text-muted-foreground">
								{candidate.title}
								{" · "}
								{t("downloads.stalled.meta", { seeders: candidate.seeders ?? 0, size: formatSizeBytes(candidate.sizeBytes) })}
							</p>
						) : (
							<p className="mt-1 text-[13px] text-muted-foreground">{t("downloads.stalled.none")}</p>
						)}
						{fault?.id === offer.torrentId && <p className="mt-1 text-[13px] text-destructive">{fault.message}</p>}
						<div className="mt-3 flex flex-wrap gap-2">
							<Button
								type="button"
								size="sm"
								variant="secondary"
								className="h-8 rounded-full px-3"
								disabled={busy || !candidate}
								onClick={() => void runSwap(offer.torrentId)}
							>
								{t("downloads.stalled.swap")}
							</Button>
							<Button type="button" size="sm" variant="ghost" className="h-8 rounded-full px-3" disabled={busy} onClick={() => void runKeep(offer.torrentId)}>
								{t("downloads.stalled.keep")}
							</Button>
						</div>
					</div>
				);
			})}
		</section>
	);
}
