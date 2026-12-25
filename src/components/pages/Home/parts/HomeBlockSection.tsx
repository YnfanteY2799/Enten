import { homeBlockDataOptions, type HomeBlock, type HomeBlockPayload } from "@/api/Home/index.ts";
import { cn, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { blockTitleKey, emptyCopyKey } from "../utils/index.ts";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import HomeBlockControls from "./HomeBlockControls.tsx";
import { useVisitStore } from "@/stores/visitStore.ts";
import HomeBlockItems from "./HomeBlockItems.tsx";
import HomeWelcome from "./HomeWelcome.tsx";

import type { Mode } from "@/types/common.ts";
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

type HomeBlockBodyProps = { block: HomeBlock; data: HomeBlockPayload | undefined; isLoading: boolean; error: Error | null; welcome: boolean };

/** The cards of a block, or why there are none. An error shows above cards that are still cached. `welcome` puts Kaeru beside them. */
function HomeBlockBody({ block, data, isLoading, error, welcome }: HomeBlockBodyProps): ReactNode {
	// Hooks
	const t = useT();

	if (isLoading) return <p className="py-6 text-[13.5px] text-muted-foreground">{t("home.loading")}</p>;

	// Constants
	const items = data?.items ?? [];

	const cards = (
		<>
			{error && <FormError className="py-6 text-[13.5px]">{ipcMessage(error, t("home.empty.error"))}</FormError>}
			{!error && items.length === 0 && <EmptyNote className="px-4 py-8">{t(emptyCopyKey(data?.emptyReason, block.type))}</EmptyNote>}
			{items.length > 0 && <HomeBlockItems items={items} layout={block.config.layout} />}
		</>
	);
	if (!welcome || error) return cards;

	return (
		// Beside the cards, or over them where there is no room: under them it is below the fold of a small window.
		// Clipped sideways, or Kaeru hopping in at the edge gives the page a scrollbar.
		<div className="flex flex-col-reverse gap-5 overflow-x-clip xl:flex-row xl:items-end xl:gap-8">
			<div className={cn("min-w-0", (items.length === 0 || block.config.layout !== "carousel") && "xl:flex-1")}>{cards}</div>
			<HomeWelcome last={items[0]} />
		</div>
	);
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
	const returned = useVisitStore((state) => state.returned);
	const query = useQuery({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && block.config.hidden !== true });

	if (block.config.hidden === true && !editing) return null;

	// Constants
	const title = block.config.title?.trim() || t(blockTitleKey(block.type));
	const data = isTauriRuntime() ? query.data : demoPayload(block.id);

	return (
		<section className={cn("flex flex-col gap-3", block.config.hidden && "opacity-60")}>
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<h2 className="font-heading text-[22px] font-bold tracking-tight">{title}</h2>
					{data?.stale && <p className="text-[12px] text-muted-foreground">{t("home.stale")}</p>}
				</div>
				{editing && <HomeBlockControls isFirst={isFirst} isLast={isLast} onMove={onMove} onRemove={onRemove} onConfigure={onConfigure} />}
			</div>
			<HomeBlockBody block={block} data={data} isLoading={query.isLoading} error={query.error} welcome={returned && !editing && block.type === "continue"} />
		</section>
	);
}
