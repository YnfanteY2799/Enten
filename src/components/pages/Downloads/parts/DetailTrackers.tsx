import { BroadcastIcon, CheckIcon, CopyIcon, ShareNetworkIcon, type Icon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import Chip from "@/components/ui/Chip.tsx";

type DetailTrackersProps = {
	trackers: ReadonlyArray<string>;
	/** `null` when DHT is off or not allowed. */
	dhtNodes: number | null;
	private: boolean;
};

type Tracker = { host: string; protocol: string };

function readTracker(url: string): Tracker {
	const [, protocol = "", host = url] = /^(\w+):\/\/([^/:]+)/.exec(url) ?? [];
	return { host, protocol: protocol.toUpperCase() };
}

function TrackerRow({ icon: Glyph, title, detail, end }: { icon: Icon; title: string; detail: ReactNode; end: ReactNode }): ReactNode {
	return (
		<li className="flex items-center gap-3.5 px-4 py-3">
			<Glyph aria-hidden className="size-4.5 shrink-0 text-foreground/55" />
			<div className="min-w-0 flex-1">
				<p className="truncate text-[13.5px] font-medium">{title}</p>
				<div className="truncate text-[12px] text-muted-foreground">{detail}</div>
			</div>
			{end}
		</li>
	);
}

/**
 * Where the engine asks for peers: the DHT, then every tracker of the torrent.
 *
 * Trap: the engine keeps its trackers' answers to itself, so this list cannot say which one is down. The note under it says so.
 *
 * @example
 * ```tsx
 * <DetailTrackers trackers={details.trackers} dhtNodes={212} private={false} />
 * ```
 */
export default function DetailTrackers({ trackers, dhtNodes, private: isPrivate }: DetailTrackersProps): ReactNode {
	// State
	const [copied, setCopied] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const dht = isPrivate ? "downloads.trackers.dhtPrivate" : dhtNodes === null ? "downloads.trackers.dhtOff" : "downloads.trackers.dhtNodes";

	// Functions
	async function copy(url: string): Promise<void> {
		await navigator.clipboard.writeText(url);
		setCopied(url);
	}

	return (
		<div className="flex flex-col gap-3">
			<ul className="m-0 list-none divide-y divide-border/60 rounded-2xl border border-border/70 bg-card/60 p-0">
				<TrackerRow
					title="DHT"
					icon={ShareNetworkIcon}
					detail={t(dht, { count: dhtNodes ?? 0 })}
					end={(dhtNodes ?? 0) > 0 && <Chip className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">{t("downloads.trackers.on")}</Chip>}
				/>
				{trackers.map((url) => {
					const { host, protocol } = readTracker(url);
					return (
						<TrackerRow
							key={url}
							title={host}
							icon={BroadcastIcon}
							detail={<span className="font-mono">{url}</span>}
							end={
								<>
									{protocol !== "" && <Chip tone="outline">{protocol}</Chip>}
									<button
										type="button"
										onClick={(): void => void copy(url).catch(() => undefined)}
										aria-label={t(copied === url ? "downloads.trackers.copied" : "downloads.trackers.copy", { host })}
										className={cn(
											FOCUS_RING,
											"grid size-8 shrink-0 place-items-center rounded-full text-foreground/55 transition-colors hover:bg-foreground/7 hover:text-foreground",
										)}
									>
										{copied === url ? <CheckIcon weight="bold" className="size-4" /> : <CopyIcon className="size-4" />}
									</button>
								</>
							}
						/>
					);
				})}
			</ul>
			<p className="px-1 text-[12.5px] leading-relaxed text-muted-foreground">
				{t(trackers.length === 0 ? "downloads.trackers.none" : "downloads.trackers.note")}
			</p>
		</div>
	);
}
