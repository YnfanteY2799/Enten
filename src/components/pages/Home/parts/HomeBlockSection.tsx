import { homeBlockDataOptions, type HomeBlock, type HomeBlockItem, type HomeBlockPayload } from "@/api/Home/index.ts";
import { ArrowDownIcon, ArrowUpIcon, GearIcon, TrashIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { blockTitleKey, emptyCopyKey } from "../utils/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import HomeItemCard from "./HomeItemCard.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

type HomeBlockSectionProps = {
	block: HomeBlock;
	mode: Mode;
	editing: boolean;
	isFirst: boolean;
	isLast: boolean;
	onMove: (direction: -1 | 1) => void;
	onRemove: () => void;
	onConfigure: () => void;
};

function homeItemKey(item: HomeBlockItem): string {
	if (item.infohash) return item.infohash;
	if (item.magnet) return item.magnet;
	if (item.seriesId !== undefined) return `series:${item.seriesId}`;
	if (item.sourceId) return `source:${item.sourceId}`;
	return `${item.title}\0${item.subtitle ?? ""}\0${item.poster ?? ""}`;
}

function demoPayload(blockId: string): HomeBlockPayload {
	return {
		blockId,
		stale: false,
		fetchedAt: Date.now(),
		items: [
			{ title: "Frieren — continue", subtitle: "42%" },
			{ title: "Batch S01", subtitle: "Ready" },
		],
	};
}

/**
 * One Home block: title chrome, loading/empty/error, item layout.
 *
 * @example
 * ```tsx
 * <HomeBlockSection block={b} mode="anime" editing={false} … />
 * ```
 */
export default function HomeBlockSection(props: HomeBlockSectionProps): ReactNode {
	// Props
	const { block, mode, editing, isFirst, isLast, onMove, onRemove, onConfigure } = props;

	// Hooks
	const t = useT();
	const query = useQuery({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && block.config.hidden !== true });

	if (block.config.hidden === true && !editing) return null;

	// Constants
	const title = block.config.title?.trim() || t(blockTitleKey(block.type));
	const data = isTauriRuntime() ? query.data : demoPayload(block.id);
	const emptyKey = emptyCopyKey(data?.emptyReason, block.type);
	const isLoading = isTauriRuntime() && query.isLoading;
	const isError = isTauriRuntime() && query.isError;
	const layout = block.config.layout;
	const items = data?.items ?? [];

	return (
		<section className={cn("flex flex-col gap-3", block.config.hidden && "opacity-60")}>
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<h2 className="font-heading text-[22px] font-bold tracking-tight">{title}</h2>
					{data?.stale && <p className="text-[12px] text-muted-foreground">{t("home.stale")}</p>}
				</div>
				{editing && (
					<div className="flex shrink-0 items-center gap-1">
						<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" disabled={isFirst} onClick={(): void => onMove(-1)}>
							<ArrowUpIcon weight="bold" className="size-4" />
						</Button>
						<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" disabled={isLast} onClick={(): void => onMove(1)}>
							<ArrowDownIcon weight="bold" className="size-4" />
						</Button>
						<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" onClick={onConfigure}>
							<GearIcon weight="bold" className="size-4" />
						</Button>
						<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0 text-destructive" onClick={onRemove}>
							<TrashIcon weight="bold" className="size-4" />
						</Button>
					</div>
				)}
			</div>
			{isLoading && <p className="py-6 text-[13.5px] text-muted-foreground">{t("home.loading")}</p>}
			{isError && (
				<p role="alert" className="py-6 text-[13.5px] text-destructive">
					{query.error instanceof Error ? query.error.message : t("home.empty.error")}
				</p>
			)}
			{!isLoading && !isError && items.length === 0 && (
				<p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-[13.5px] text-muted-foreground">{t(emptyKey)}</p>
			)}
			{!isLoading && items.length > 0 && (
				<div
					className={cn(
						layout === "list" && "flex flex-col gap-2",
						layout === "carousel" && "flex gap-3 overflow-x-auto pb-1",
						(layout === "grid" || layout === "hero") && "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
						layout === "hero" && "lg:grid-cols-2",
						layout === "carousel" && "*:w-38 *:shrink-0 sm:*:w-44",
					)}
				>
					{items.map((item) => (
						<HomeItemCard key={homeItemKey(item)} item={item} layout={layout} />
					))}
				</div>
			)}
		</section>
	);
}
