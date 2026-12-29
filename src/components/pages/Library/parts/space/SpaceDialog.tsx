import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { libraryFoldersOptions, type LibraryItem } from "@/api/Library/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import useSpace from "../../utils/useSpace.ts";
import { LINK } from "../line/classes.ts";
import MoveDialog from "../MoveDialog.tsx";
import SpaceRow from "./SpaceRow.tsx";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";

const PILL = "h-9 rounded-full px-4 text-[13px] tabular-nums";

function SpaceBody({ mode }: { mode: Mode }): ReactNode {
	// State
	const [moving, setMoving] = useState<ReadonlyArray<LibraryItem> | null>(null);

	// Hooks
	const t = useT();
	const { ready, lines, onlyDone, setOnlyDone, done, all, marked, toggle, markAll, busy, said, problem, bin } = useSpace(mode);
	const { data: folders = [] } = useQuery({ ...libraryFoldersOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const picked = lines.filter(({ item }) => marked.has(item.seriesId));
	const bytes = picked.reduce((sum, { seen }) => sum + seen.bytes, 0);
	const most = lines[0]?.seen.bytes ?? 1;
	const none = picked.length === 0;

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.freeUp.title")}</Title>
				<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.freeUp.body", { mode })}</Description>
				{all > 0 && (
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 pb-4">
						{done > 0 && done < all && (
							<Segmented
								aria-label={t("library.freeUp.which")}
								value={onlyDone ? "done" : "all"}
								onValueChange={(next): void => setOnlyDone(next === "done")}
								options={[
									{ value: "done", label: t("library.freeUp.done", { count: done }) },
									{ value: "all", label: t("library.freeUp.all", { count: all }) },
								]}
							/>
						)}
						<button type="button" data-mark-all disabled={busy} onClick={(): void => markAll(none)} className={cn(FOCUS_RING, LINK, "ml-auto text-[13.5px]")}>
							{t(none ? "library.freeUp.mark" : "library.freeUp.unmark")}
						</button>
					</div>
				)}
			</Header>
			<div className="min-h-0 flex-1 overflow-y-auto border-y border-border/60 px-0.5">
				{ready && all === 0 && <p className="py-6 text-[14px] text-muted-foreground">{t("library.freeUp.empty", { mode })}</p>}
				<ul className="m-0 list-none p-0">
					{lines.map((line) => (
						<SpaceRow
							line={line}
							most={most}
							disabled={busy}
							key={line.item.seriesId}
							marked={marked.has(line.item.seriesId)}
							onToggle={(): void => toggle(line.item.seriesId)}
						/>
					))}
				</ul>
			</div>
			<FormError className="shrink-0 pt-3">{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<p role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty tabular-nums">
					{said ?? (none ? null : t("library.freeUp.picked", { size: formatSizeBytes(bytes) }))}
				</p>
				<Close
					render={
						<Button type="button" variant="ghost" className={PILL}>
							{t("dialog.close")}
						</Button>
					}
				/>
				{folders.length > 1 ? (
					<Button
						type="button"
						data-space-move
						variant="outline"
						className={PILL}
						disabled={busy || none}
						onClick={(): void => setMoving(picked.map(({ item }) => item))}
					>
						{t("library.freeUp.move")}
					</Button>
				) : (
					<Link to="/Settings?g=library" className={cn(LINK, "text-[13px]")}>
						{t("library.freeUp.addFolder")}
					</Link>
				)}
				<Button type="button" data-space-bin disabled={busy || none} onClick={(): void => void bin()} className={cn(PILL, "px-5")}>
					{t("library.health.bin", { count: picked.reduce((sum, { seen }) => sum + seen.fileIds.length, 0) })}
				</Button>
			</Footer>
			<MoveDialog mode={mode} items={moving} onClose={(): void => setMoving(null)} />
		</>
	);
}

/**
 * *Free up space* (D-93): what is watched or read and still here, by size, with another folder or the recycle bin for it. The bin takes
 * only watched files. A move takes the whole series.
 *
 * @example
 * ```tsx
 * <SpaceDialog mode="anime" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function SpaceDialog({ mode, open, onOpenChange }: { mode: Mode; open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(820px,88dvh)] flex-col"
			>
				{open && <SpaceBody key={mode} mode={mode} />}
			</Content>
		</Dialog>
	);
}
