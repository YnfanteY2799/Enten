import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useRef, useState, type ReactNode } from "react";
import FormError from "@/components/ui/FormError.tsx";
import useDuplicates from "../../utils/useDuplicates.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretDownIcon } from "@phosphor-icons/react";
import DuplicateGroup from "./DuplicateGroup.tsx";

import { NO_MARKS, type DuplicateSeries } from "../../utils/duplicates.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type DuplicatesBodyProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	/** Files are on their way to the bin: the dialog stays until it is known how that went. */
	onBusy: (busy: boolean) => void;
};

function DuplicatesBody({ mode, items, onBusy }: DuplicatesBodyProps): ReactNode {
	// Refs
	const saidRef = useRef<HTMLParagraphElement>(null);

	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { offered, kept, marks, going, busy, cleaned, problem, loading, isSpared, toggle, markOthers, keep, clean } = useDuplicates(mode, items);

	// Constants
	const count = going.ids.length;
	const keptCount = kept.reduce((sum, { units }) => sum + units.length, 0);
	const said = busy
		? t("library.duplicates.busy")
		: cleaned
			? t("library.duplicates.done", { count: cleaned.removed, size: formatSizeBytes(cleaned.freed) })
			: count > 0
				? t("library.duplicates.marked", { size: formatSizeBytes(going.bytes) })
				: t("library.duplicates.unmarked");

	// Functions
	async function send(): Promise<void> {
		onBusy(true);
		await clean();
		onBusy(false);
		// The button has nothing left to send, and a button that is off loses the focus.
		saidRef.current?.focus();
	}

	function renderGroups(groups: ReadonlyArray<DuplicateSeries>): ReactNode {
		return groups.map((series) => (
			<DuplicateGroup
				busy={busy}
				marks={marks.get(series.item.seriesId) ?? NO_MARKS}
				onKeep={keep}
				series={series}
				onToggle={toggle}
				onMarkOthers={markOthers}
				key={series.item.seriesId}
				spared={isSpared(series.item)}
			/>
		));
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.duplicates.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.duplicates.body", { mode })}</Description>
			</Header>
			<div className="min-h-0 flex-1 overflow-y-auto border-y border-border/60 px-0.5">
				{offered.length === 0 && !loading && <p className="py-6 text-[14px] text-muted-foreground">{t("library.duplicates.none")}</p>}
				{renderGroups(offered)}
				{keptCount > 0 && (
					<div className="border-t border-border/60 py-2 first:border-0">
						<button
							type="button"
							data-kept-list
							aria-expanded={open}
							onClick={(): void => setOpen(!open)}
							className={cn(FOCUS_RING, "flex h-10 items-center gap-2 rounded-full px-3 text-[14px] font-medium hover:bg-foreground/6")}
						>
							<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 transition-transform", !open && "-rotate-90")} />
							{t("library.duplicates.kept", { mode, count: keptCount })}
						</button>
						{open && renderGroups(kept)}
					</div>
				)}
			</div>
			<FormError className="shrink-0 pt-3">{problem}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<p ref={saidRef} tabIndex={-1} role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty tabular-nums outline-none">
					{said}
				</p>
				<Close
					render={
						<Button type="button" variant="ghost" disabled={busy} className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
				<Button
					type="button"
					data-clean
					variant="destructive"
					disabled={busy || count === 0}
					onClick={(): void => void send()}
					className="h-9 rounded-full px-5 text-[13px] tabular-nums"
				>
					{t("library.duplicates.send", { count })}
				</Button>
			</Footer>
		</>
	);
}

type DuplicatesDialogProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
};

/**
 * *Duplicates* (F40): the episodes, chapters and volumes that are here in more than one file. The best file of each stays, the others are
 * marked, and nothing goes before *Send to the bin*.
 *
 * Why no undo toast: the files are in the recycle bin, and that is where they come back from.
 *
 * @example
 * ```tsx
 * <DuplicatesDialog mode="anime" items={items} open={open} onOpenChange={setOpen} />
 * ```
 */
export default function DuplicatesDialog({ mode, items, open, onOpenChange }: DuplicatesDialogProps): ReactNode {
	// State
	const [busy, setBusy] = useState<boolean>(false);

	// Functions
	function setOpen(next: boolean): void {
		if (!busy) onOpenChange(next);
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<Content size="xl" open={open} dismissible backdrop="blur" position="center" onOpenChange={setOpen} className="flex max-h-[min(820px,88dvh)] flex-col">
				{open && <DuplicatesBody key={mode} mode={mode} items={items} onBusy={setBusy} />}
			</Content>
		</Dialog>
	);
}
