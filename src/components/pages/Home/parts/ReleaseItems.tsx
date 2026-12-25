import useSearchGet from "@/components/pages/Search/utils/useSearchGet.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import ReleaseCard, { type ReleaseGet } from "./ReleaseCard.tsx";
import { CARDS, ROW_PAPER } from "../utils/looks.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { itemKey } from "../utils/words.ts";
import Carousel from "./Carousel.tsx";

import type { HomeBlockItem, HomeLayout } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ReleaseItemsProps = { mode: Mode; name: string; layout: HomeLayout; items: ReadonlyArray<HomeBlockItem> };

/**
 * Releases and downloads as tickets, in any layout. *Get* works as in Search: Safety reads the torrent first and asks when it found something.
 *
 * @example
 * ```tsx
 * <ReleaseItems mode="anime" layout="grid" items={items} name="Latest from Nyaa" />
 * ```
 */
export default function ReleaseItems({ mode, name, layout, items }: ReleaseItemsProps): ReactNode {
	// Hooks
	const get = useSearchGet(mode);

	// Constants
	const row = layout === "list";

	const tickets = items.map((item) => {
		const key = itemKey(item);
		const { release } = item;
		const action: ReleaseGet | undefined = release && {
			phase: get.phases[key] ?? "idle",
			error: get.errors[key] ?? null,
			note: get.notes[key] ?? null,
			onGet: () => void get.start(release, key),
		};
		return (
			<li key={key} className={cn("min-w-0", row && "border-b border-border/50 last:border-b-0", layout === "carousel" && "w-[min(24rem,88%)] shrink-0")}>
				<ReleaseCard mode={mode} item={item} look={row ? "row" : "card"} get={action} className={row ? undefined : "h-full"} />
			</li>
		);
	});

	return (
		<>
			{layout === "carousel" ? (
				<Carousel label={name}>{tickets}</Carousel>
			) : (
				<ul className={cn(row ? ROW_PAPER : cn(CARDS.ticket, "p-0"), "m-0 list-none")}>{tickets}</ul>
			)}
			<GetConfirmDialog
				open={get.pending !== null}
				title={get.pending?.torrent.name ?? ""}
				report={get.pending?.torrent.report ?? null}
				busy={get.busy}
				error={get.error}
				onOpenChange={(open): void => {
					if (!open) get.cancelPending();
				}}
				onConfirm={(): void => void get.confirm()}
			/>
		</>
	);
}
