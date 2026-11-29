import type { FlyoutKind, SidebarData, SidebarItemDef, SourceHealth } from "../utils/types.ts";
import type { ReactNode } from "react";

const PLURAL = new Intl.PluralRules("en");

function sourceHealthClass(health: SourceHealth["health"]): string {
	switch (health) {
		case "failing":
			return "text-[11px] font-semibold text-red-600 dark:text-red-400";
		case "slow":
			return "text-[11px] font-semibold text-amber-700 dark:text-amber-300";
		default:
			return "text-[11px] text-emerald-700 tabular-nums dark:text-emerald-400";
	}
}

function sourceHealthLabel(source: SourceHealth): string {
	switch (source.health) {
		case "ok":
			return `${source.latency} ms`;
		case "slow":
			return "Slow";
		default:
			return "Failing";
	}
}

function Empty({ children }: { children: ReactNode }): ReactNode {
	return <p className="px-1 py-2 text-[12.5px] text-muted-foreground">{children}</p>;
}

type FlyoutBodyProps = { kind: FlyoutKind; item: SidebarItemDef; data: SidebarData };

/**
 * Kind-specific preview list inside a collapsed-rail flyout.
 *
 * @example
 * ```tsx
 * <FlyoutBody kind={item.flyout ?? "tooltip"} item={item} data={data} />
 * ```
 */
export default function FlyoutBody({ kind, item, data }: FlyoutBodyProps): ReactNode {
	switch (kind) {
		case "downloads": {
			const rows = data.transfers.slice(0, 4);
			if (!rows.length) return <Empty>Nothing in the queue.</Empty>;
			return (
				<ul className="flex flex-col gap-2">
					{rows.map((transfer) => (
						<li key={transfer.id} className="px-1">
							<div className="flex items-baseline justify-between gap-2">
								<span className="truncate text-[12.5px] font-medium">{transfer.title}</span>
								<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
									{transfer.state === "downloading" ? `${transfer.speed.toFixed(1)} MB/s` : transfer.state === "paused" ? "Paused" : "Queued"}
								</span>
							</div>
							<div className="mt-1.5 h-0.75 overflow-hidden rounded-full bg-foreground/10">
								<div className="h-full rounded-full bg-primary" style={{ width: `${transfer.pct}%` }} />
							</div>
							<div className="mt-0.5 text-[11px] text-muted-foreground">{transfer.label}</div>
						</li>
					))}
				</ul>
			);
		}
		case "following": {
			const fresh = data.following.filter((entry) => entry.isNew);
			return (
				<div>
					{fresh.length > 0 && <p className="mb-2 px-1 text-[11.5px] text-muted-foreground">{fresh.length} new this week</p>}
					<ul className="flex flex-col">
						{data.following.slice(0, 5).map((series) => (
							<li key={series.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1.5">
								<span className="truncate text-[12.5px] font-medium">{series.title}</span>
								<span className="shrink-0 text-[11px] text-muted-foreground">
									{series.isNew ? <span className="font-semibold text-primary">{series.meta}</span> : series.meta}
								</span>
							</li>
						))}
					</ul>
				</div>
			);
		}
		case "library":
			return (
				<ul className="flex flex-col gap-2">
					{data.library.slice(0, 4).map((series) => (
						<li key={series.id} className="px-1">
							<div className="flex items-baseline justify-between gap-2">
								<span className="truncate text-[12.5px] font-medium">{series.title}</span>
								<span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{series.progress}</span>
							</div>
							<div className="mt-1.5 h-0.75 overflow-hidden rounded-full bg-foreground/10">
								<div className="h-full rounded-full bg-primary" style={{ width: `${series.pct}%` }} />
							</div>
						</li>
					))}
				</ul>
			);
		case "sources":
			return (
				<ul className="flex flex-col">
					{data.sources.map((source) => (
						<li key={source.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-1.5">
							<span className="truncate text-[12.5px] font-medium">{source.name}</span>
							<span className={sourceHealthClass(source.health)}>{sourceHealthLabel(source)}</span>
						</li>
					))}
				</ul>
			);
		case "sync": {
			const { connected, conflicts, lastSync } = data.sync;
			const conflictWord = PLURAL.select(conflicts) === "one" ? "conflict" : "conflicts";
			return (
				<div className="px-1 text-[12.5px] leading-relaxed">
					{connected.length > 0 ? (
						<p>
							Tracking on {connected.join(" · ")}
							{lastSync && <span className="text-muted-foreground"> · synced {lastSync}</span>}
						</p>
					) : (
						<p className="text-muted-foreground">No tracker connected yet.</p>
					)}
					{conflicts > 0 && (
						<p className="mt-1.5 font-medium text-amber-700 dark:text-amber-300">
							{conflicts} {conflictWord} waiting
						</p>
					)}
				</div>
			);
		}
		default:
			return <p className="px-1 text-[12.5px] text-muted-foreground">Open {item.label}.</p>;
	}
}
