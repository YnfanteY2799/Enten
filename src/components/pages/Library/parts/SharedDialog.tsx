import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSharing from "../utils/useSharing.ts";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import SharedRow from "./SharedRow.tsx";

import type { LibraryItem, LibraryShare } from "@/api/Library/index.ts";

type Shared = { item: LibraryItem; share: LibraryShare };

const keyOf = ({ item, share }: Shared): string => `${item.seriesId}-${share.torrentId}`;

function SharedBody({ items }: { items: ReadonlyArray<LibraryItem> }): ReactNode {
	// State
	/** What was stopped here. It stays in the list, so it can be shared again. */
	const [stopped, setStopped] = useState<ReadonlyArray<Shared>>([]);

	// Hooks
	const t = useT();
	const { setShared, busy, problem } = useSharing();

	// Constants
	const live = items.flatMap((item): Array<Shared> => item.shares.map((share) => ({ item, share })));
	const on = new Set(live.map(keyOf));
	const rows = [...live, ...stopped.filter((row) => !on.has(keyOf(row)))].sort((a, b) => b.share.torrentId - a.share.torrentId);
	const ids = [...new Set(live.map(({ share }) => share.torrentId))];

	// Functions
	function stop(torrentIds: ReadonlyArray<number>): void {
		const stopping = new Set(torrentIds);
		const ending = live.filter(({ share }) => stopping.has(share.torrentId));
		const keys = new Set(ending.map(keyOf));
		setStopped((now) => [...now.filter((row) => !keys.has(keyOf(row))), ...ending]);
		void setShared(torrentIds, false);
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.shared.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-muted-foreground">{t("library.shared.body")}</Description>
			</Header>
			{rows.length > 0 ? (
				<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto border-y border-border/60 px-0.5">
					{rows.map((row) => (
						<SharedRow
							busy={busy}
							item={row.item}
							key={keyOf(row)}
							share={row.share}
							stopped={!on.has(keyOf(row))}
							onStop={(): void => stop([row.share.torrentId])}
							onAgain={(): void => void setShared([row.share.torrentId], true)}
						/>
					))}
				</ul>
			) : (
				<p role="status" className="py-6 text-[14px] text-muted-foreground">
					{t("library.shared.empty")}
				</p>
			)}
			<FormError>{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<Link
					to="/Downloads?tab=seeding"
					className="mr-auto text-[13.5px] font-medium underline decoration-foreground/40 underline-offset-4 hover:decoration-primary"
				>
					{t("library.shared.downloads")}
				</Link>
				{ids.length > 1 && (
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						data-stop-all
						className="h-9 rounded-full bg-transparent px-4 text-[13px]"
						onClick={(): void => stop(ids)}
					>
						{t("library.shared.stopAll")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
			</Footer>
		</>
	);
}

/**
 * *What you share* (D-85): everything of this library that others can download from this computer now, with *Stop* for each and for all. What you
 * stop stays in the list until you close it, with *Share again*.
 *
 * @example
 * ```tsx
 * <SharedDialog items={items} open={open} onOpenChange={setOpen} />
 * ```
 */
export default function SharedDialog({
	items,
	open,
	onOpenChange,
}: {
	items: ReadonlyArray<LibraryItem>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(760px,85dvh)] flex-col"
			>
				{open && <SharedBody items={items} />}
			</Content>
		</Dialog>
	);
}
