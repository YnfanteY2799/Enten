import useQueue from "@/components/session/utils/useQueue.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import useShield from "@/utils/hooks/useShield.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { QueueIcon, XIcon } from "@phosphor-icons/react";
import { RING } from "../RoundButton.tsx";

import type { NextUp } from "../../utils/episodes.ts";
import type { ReactNode } from "react";

/**
 * The play queue over the episodes (D-93): what plays before the series goes on. Nothing while it is empty.
 *
 * @example
 * ```tsx
 * <QueueList fileId={12} onOpen={open} />
 * ```
 */
export default function QueueList({ fileId, onOpen }: { fileId: number | null; onOpen: (unit: NextUp) => void }): ReactNode {
	// Hooks
	const t = useT();
	const { queue, remove } = useQueue();
	const shield = useShield("anime");

	// Constants
	const waiting = queue.flatMap((one) => (one.fileId !== null && one.fileId !== fileId ? [{ ...one, fileId: one.fileId }] : []));
	if (waiting.length === 0) return null;

	return (
		<section aria-label={t("queue.title")} className="mb-3 border-b border-white/15 pb-3">
			<h3 className="m-0 px-2.5 pb-1 text-[12.5px] font-semibold text-white/75">{t("queue.title")}</h3>
			<ol className="m-0 flex list-none flex-col gap-0.5 p-0">
				{waiting.map(({ unitId, seriesId, series, cover, kind, number, title: own, fraction, fileId: id }) => {
					const title = shield.titleOf({ seriesId, kind, number, title: own, seen: fraction > 0 });
					const unit = unitName({ kind, number }, t);
					const name = `${series} ${unit}`;
					return (
						<li key={unitId} className="flex items-center gap-1">
							<button
								type="button"
								onClick={(): void => onOpen({ file: { id, path: null }, kind, number, title, of: { seriesId, title: series, cover, queued: true } })}
								className={`${RING} flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/10`}
							>
								<QueueIcon aria-hidden weight="bold" className="size-4 shrink-0 text-white/70" />
								<span className="min-w-0 flex-1">
									<span className="block truncate font-medium">{series}</span>
									<span className="block truncate text-[12.5px] text-white/70">{title ? `${unit} · ${title}` : unit}</span>
								</span>
							</button>
							<button
								type="button"
								title={t("queue.remove")}
								onClick={(): void => remove(unitId, name)}
								aria-label={t("queue.remove.label", { name })}
								className={`${RING} grid size-8 shrink-0 place-items-center rounded-full text-white/75 hover:bg-white/15 hover:text-white`}
							>
								<XIcon aria-hidden weight="bold" className="size-3.5" />
							</button>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
