import { MENU_ITEM, MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import CategoryPopover from "../categories/CategoryPopover.tsx";
import { ArrowBendUpRightIcon, BooksIcon, FolderSimpleIcon, HeartIcon, QueueIcon, TagSimpleIcon, TextAaIcon, TrashIcon } from "@phosphor-icons/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { GLYPHS } from "../../utils/shelf.ts";
import { usePicked } from "../../utils/picked.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { countWords } from "../../utils/filter.ts";
import { libraryFoldersOptions } from "@/api/Library/index.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import MoveDialog from "../MoveDialog.tsx";
import TidyDialog from "../tidy/TidyDialog.tsx";
import useQueue from "@/components/session/utils/useQueue.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";
import { BAR_BUTTON, BAR_WORDS } from "./classes.ts";
import { m } from "motion/react";
import AddTag from "./AddTag.tsx";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem, ListStatus, ManyChange } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type SelectBarProps = {
	mode: Mode;
	/** The whole library, for the tags there are. */
	items: ReadonlyArray<LibraryItem>;
	/** What is on the shelf, in its order. */
	shown: ReadonlyArray<LibraryItem>;
	edits: LibraryEdits;
};

const MOVES: ReadonlyArray<ReadonlyArray<ListStatus>> = [
	["current", "completed", "planning", "dropped"],
	["paused", "repeating"],
];
/** The undo toasts stand over the bar by this much, and over the list of categories while it is open. */
const LIFT = "4.5rem";
/** As many tags as a series can have. */
const MOST_TAGS = 20;

const has = ({ tags }: LibraryItem, tag: string): boolean => tags.some((one) => one.toLowerCase() === tag.toLowerCase());

/**
 * The bar of *Select* (F71), at the foot of the window while it is on: how many are picked, all of them at once, and what to do with them. It only
 * changes the ones on the shelf, so nothing the filter hides is touched. Esc ends it.
 *
 * Trap: `--toast-lift` makes the undo toasts stand over it.
 *
 * @example
 * ```tsx
 * {selecting && <SelectBar mode="anime" items={items} shown={shown} edits={edits} />}
 * ```
 */
export default function SelectBar({ mode, items, shown, edits }: SelectBarProps): ReactNode {
	// State
	const [moving, setMoving] = useState<boolean>(false);
	/** The series whose names are looked at. */
	const [tidying, setTidying] = useState<ReadonlyArray<number> | null>(null);

	// Hooks
	const t = useT();
	const { data: folders = [] } = useQuery({ ...libraryFoldersOptions(mode), enabled: isTauriRuntime() });
	const { ids, pick, stop } = usePicked();
	const { add } = useQueue();

	// Memoized Constants
	const picked = useMemo(() => shown.filter(({ seriesId }) => ids.has(seriesId)), [shown, ids]);
	const known = useMemo(() => countWords(items.flatMap(({ tags }) => tags)).map(({ value }) => value), [items]);
	const worn = useMemo(() => countWords(picked.flatMap(({ tags }) => tags)), [picked]);

	// Constants
	const none = picked.length === 0;
	const ready = mode === "anime" ? picked.flatMap(({ next }) => (next && next.fileId !== null ? [next.unitId] : [])) : [];
	const onDisk = picked.some(({ bytes }) => bytes > 0);
	const all = !none && picked.length === shown.length;
	const loved = !none && picked.every(({ favorite }) => favorite !== null);

	// Functions
	/** Only the ones it changes are sent and counted. */
	function run(change: ManyChange, touched: ReadonlyArray<LibraryItem>, say: (count: number) => string): void {
		if (touched.length > 0) edits.several(touched, change, say(touched.length));
	}

	function move(status: ListStatus): void {
		const name = t(`library.status.${status}`, { mode });
		run(
			{ status },
			picked.filter((item) => item.status !== status),
			(count) => t("library.several.moved", { count, status: name }),
		);
	}

	function addTag(tag: string): void {
		const without = picked.filter((item) => !has(item, tag));
		const full = without.find(({ tags }) => tags.length >= MOST_TAGS);
		if (full) showToast({ key: "library-several-full", tone: "error", text: t("library.several.tag.full", { name: full.title }) });
		else run({ addTags: [tag] }, without, (count) => t("library.several.tag.added", { count, tag }));
	}

	function takeTag(tag: string): void {
		run(
			{ removeTags: [tag] },
			picked.filter((item) => has(item, tag)),
			(count) => t("library.several.tag.taken", { count, tag }),
		);
	}

	function love(): void {
		run(
			{ favorite: !loved },
			picked.filter(({ favorite }) => (favorite !== null) === loved),
			(count) => t(loved ? "library.several.unloved" : "library.several.loved", { count }),
		);
	}

	function lift(by: string): void {
		document.documentElement.style.setProperty("--toast-lift", by);
	}

	function remove(): void {
		run({ remove: true }, picked, (count) => t("library.several.removed", { count }));
		stop();
	}

	// Effects
	useEffect(() => {
		document.documentElement.style.setProperty("--toast-lift", LIFT);
		return (): void => void document.documentElement.style.removeProperty("--toast-lift");
	}, []);

	useEffect(() => {
		function onKey(event: KeyboardEvent): void {
			// A menu or a dialog that closes with it has said so by now.
			if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="menu"], [role="dialog"]')) stop();
		}
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, [stop]);

	return (
		<m.section
			data-select-bar
			aria-label={t("library.several.bar")}
			initial={{ opacity: 0, y: 28 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: 28 }}
			transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
			className="sticky bottom-5 z-30 mx-auto mt-6 flex w-fit max-w-full flex-wrap items-center justify-center gap-0.5 rounded-[26px] border border-foreground/14 bg-popover p-1.5 text-popover-foreground shadow-xl"
		>
			<p role="status" className="px-3 text-[13.5px] font-semibold tabular-nums">
				{t("library.several.count", { count: picked.length })}
			</p>
			<button type="button" data-pick-all className={BAR_BUTTON} onClick={(): void => pick(all ? [] : shown.map(({ seriesId }) => seriesId))}>
				{all ? t("library.several.none") : t("library.several.all", { count: shown.length })}
			</button>
			<span aria-hidden className="mx-1 h-5 w-px bg-border" />
			<Menu.Root modal={false}>
				<Menu.Trigger disabled={none} title={t("library.several.move")} className={BAR_BUTTON}>
					<ArrowBendUpRightIcon aria-hidden weight="bold" className="size-4" />
					<span className={BAR_WORDS}>{t("library.several.move")}</span>
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner side="top" sideOffset={10} className="z-50 outline-none">
						<Menu.Popup className={MENU_POPUP}>
							{MOVES.map((group, place) => (
								<div key={group[0]}>
									{place > 0 && <MenuRule />}
									{group.map((status) => (
										<MenuItem key={status} icon={GLYPHS[status]} onClick={(): void => move(status)}>
											{t(`library.status.${status}`, { mode })}
										</MenuItem>
									))}
								</div>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<CategoryPopover
				side="top"
				mode={mode}
				items={picked}
				edits={edits}
				disabled={none}
				label={t("library.cat.title")}
				onOpened={(list): void => lift(`calc(${LIFT} + ${list.offsetHeight}px + 2rem)`)}
				onClosed={(from): void => {
					// The bar can be gone by now, and has put this away.
					if (from.isConnected) lift(LIFT);
				}}
				className={BAR_BUTTON}
			>
				<BooksIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.cat.title")}</span>
			</CategoryPopover>
			<AddTag disabled={none} known={known} onAdd={addTag} />
			<Menu.Root modal={false}>
				<Menu.Trigger disabled={worn.length === 0} title={t("library.several.tag.take")} className={BAR_BUTTON}>
					<TagSimpleIcon aria-hidden weight="bold" className="size-4" />
					<span className={BAR_WORDS}>{t("library.several.tag.take")}</span>
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner side="top" sideOffset={10} className="z-50 outline-none">
						<Menu.Popup className={cn(MENU_POPUP, "max-h-80 overflow-y-auto")}>
							{worn.map(({ value, count }) => (
								<Menu.Item key={value} onClick={(): void => takeTag(value)} className={cn(MENU_ITEM, "justify-between")}>
									<span className="max-w-52 truncate">{value}</span>
									<span className="text-muted-foreground tabular-nums">{count}</span>
								</Menu.Item>
							))}
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<button type="button" disabled={none} onClick={love} title={t(loved ? "library.several.unlove" : "library.several.love")} className={BAR_BUTTON}>
				<HeartIcon aria-hidden weight={loved ? "fill" : "bold"} className={cn("size-4", loved && "text-rose-600 dark:text-rose-400")} />
				<span className={BAR_WORDS}>{t(loved ? "library.several.unlove" : "library.several.love")}</span>
			</button>
			{mode === "anime" && (
				<button
					type="button"
					data-queue-all
					disabled={ready.length === 0}
					title={t("queue.add.next")}
					onClick={(): void => add(ready, false, t("queue.count", { count: ready.length }))}
					className={BAR_BUTTON}
				>
					<QueueIcon aria-hidden weight="bold" className="size-4" />
					<span className={BAR_WORDS}>{t("queue.add.next")}</span>
				</button>
			)}
			{folders.length > 1 && (
				<button type="button" data-move-files disabled={!onDisk} onClick={(): void => setMoving(true)} title={t("library.move.action")} className={BAR_BUTTON}>
					<FolderSimpleIcon aria-hidden weight="bold" className="size-4" />
					<span className={BAR_WORDS}>{t("library.move.action")}</span>
				</button>
			)}
			<button
				type="button"
				data-tidy-names
				disabled={!onDisk}
				title={t("library.tidy.title")}
				onClick={(): void => setTidying(picked.map(({ seriesId }) => seriesId))}
				className={BAR_BUTTON}
			>
				<TextAaIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.tidy.title")}</span>
			</button>
			<TidyDialog mode={mode} open={tidying !== null} seriesIds={tidying ?? []} onClose={(): void => setTidying(null)} />
			<MoveDialog mode={mode} items={moving ? picked : null} onClose={(): void => setMoving(false)} />
			<button
				type="button"
				disabled={none}
				onClick={remove}
				title={t("library.several.remove")}
				className={cn(BAR_BUTTON, "hover:bg-destructive/12 hover:text-destructive")}
			>
				<TrashIcon aria-hidden weight="bold" className="size-4" />
				<span className={BAR_WORDS}>{t("library.several.remove")}</span>
			</button>
			<button
				type="button"
				onClick={stop}
				data-select-done
				className={cn(FOCUS_RING, "ms-1 h-9 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-88")}
			>
				{t("library.several.done")}
			</button>
		</m.section>
	);
}
