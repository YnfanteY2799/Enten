import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import PreviewSection, { PreviewGap } from "./PreviewSection.tsx";
import usePreviewDrag, { nextOf } from "../utils/usePreviewDrag.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { sectionTitle } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import PreviewTools from "./PreviewTools.tsx";
import { XIcon } from "@phosphor-icons/react";
import AddSection from "./AddSection.tsx";
import useSize from "../utils/useSize.ts";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { SectionKind } from "../utils/catalog.ts";
import type { Board } from "../utils/useBoard.ts";
import type { Mode } from "@/types/common.ts";

/** `place`: the whole Home, small, with the section lit where it stands. `close`: the section alone, large enough to read. */
type View = "place" | "close";

type LivePreviewProps = {
	mode: Mode;
	board: Board;
	selected: HomeBlock;
	onSelect: (id: string) => void;
	/** Adds a section right before another one, or at the end. */
	onAdd: (kind: SectionKind, before: string | null) => void;
	/** What each section turned out to show (a source, a genre), by id. */
	abouts: Readonly<Record<string, string | undefined>>;
	/** Example items, by section, for the ones that have nothing of their own. */
	examples: Readonly<Record<string, ReadonlyArray<HomeBlockItem>>>;
	/** How wide Home's sections are in this window. The preview lays them out at that width and scales the result. */
	pageWidth: number;
};

/** Around the sections, in Home's own pixels. */
const MARGIN = 44;
/** Under this a close look is too small to read, so the section gets less room instead. */
const CLOSE_SCALE = 0.74;
/** Kept free under the last section for the tools that float there, on screen. */
const TOOLS_ROOM = 56;
/** Where the landing line stands while the list of sections covers the rest of the window. */
const LINE_AT = 0.26;

const FADE = "[mask-image:linear-gradient(to_bottom,transparent,black_22px,black_calc(100%-22px),transparent)]";

/**
 * The live preview of the section builder: a small window on the Home you are making. It is Home itself, laid out as wide as the real one
 * and scaled down, so a grid has the columns it will have. The section you are setting up is lit where it stands, and the window follows it.
 *
 * You can arrange Home right in it: press a section to pick it, drag it to move it, press + between two to add one there, and change the
 * lit one with the tools at the foot. *Close up* shows that one alone.
 *
 * The window moves by itself only when you pick, move or change something: once you scroll it, it stays where you left it.
 *
 * @example
 * ```tsx
 * <LivePreview mode="anime" board={board} selected={block} onSelect={select} onAdd={add} abouts={{}} examples={{}} pageWidth={1112} />
 * ```
 */
export default function LivePreview({ mode, board, selected, onSelect, onAdd, abouts, examples, pageWidth }: LivePreviewProps): ReactNode {
	// Refs
	const frameRef = useRef<HTMLDivElement>(null);
	/** The user scrolled the window: leave it there. */
	const heldRef = useRef<boolean>(false);
	const shownRef = useRef<boolean>(false);
	/** Where the focus was before the list of sections opened. */
	const backRef = useRef<Element | null>(null);
	const pickerRef = useRef<HTMLDivElement>(null);

	// State
	const [view, setView] = useState<View>("place");
	const [filled, setFilled] = useState<boolean>(true);
	/** The gap a new section goes in: before this one, or at the end (`null`). */
	const [gap, setGap] = useState<{ before: string | null } | null>(null);
	/** The section where a resting link was pressed: the line under the window says so. */
	const [rested, setRested] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const [roomRef, room] = useSize<HTMLDivElement>();
	const [stageRef, stage] = useSize<HTMLDivElement>();

	// Constants
	const { blocks } = board;
	const place = view === "place";
	const fit = Math.min(1, room.width / (pageWidth + MARGIN * 2));
	const scale = place ? fit : Math.max(fit, CLOSE_SCALE);
	const ready = room.width > 0 && pageWidth > 0;
	// A hidden section is not on Home. It is here only while you set it up.
	const shown = place ? blocks.filter((block) => block.config.hidden !== true || block.id === selected.id) : [selected];
	const ids = shown.map((block) => block.id);
	const lacking = shown.some((block) => examples[block.id] !== undefined);
	/** Changes when the window has a reason to move. */
	const reason = [view, selected.id, ...ids].join(" ");
	const picking = place ? gap : null;

	// Drag
	const { drag, grab, dragged } = usePreviewDrag({ frameRef, scale, ids, onDrop: drop });

	// Effects
	useEffect(() => {
		void reason;
		heldRef.current = false;
	}, [reason]);

	useEffect(() => {
		void reason;
		const frame = frameRef.current;
		const target = frame?.querySelector<HTMLElement>(`[data-section="${CSS.escape(selected.id)}"]`);
		if (!frame || !target || !ready || stage.height === 0 || heldRef.current) return;
		const height = target.offsetHeight * scale;
		// In the middle, or from its top when it is taller than the window.
		const above = Math.max(28, (frame.clientHeight - height) / 2);
		frame.scrollTo({ top: target.offsetTop * scale - above, behavior: shownRef.current && !reduced ? "smooth" : "auto" });
		shownRef.current = true;
	}, [reason, selected.id, scale, stage.height, ready, reduced]);

	useEffect(() => {
		const frame = frameRef.current;
		if (!picking || !frame) return;
		pickerRef.current?.querySelector<HTMLElement>("fieldset button")?.focus({ preventScroll: true });
		// The line where it lands, in sight over the list.
		const next = picking.before === null ? null : frame.querySelector<HTMLElement>(`[data-section="${CSS.escape(picking.before)}"]`);
		const line = (next ? next.offsetTop : stage.height) * scale;
		heldRef.current = true;
		frame.scrollTo({ top: line - frame.clientHeight * LINE_AT, behavior: reduced ? "auto" : "smooth" });
	}, [picking, scale, reduced, stage.height]);

	// Functions
	function hold(): void {
		heldRef.current = true;
	}

	function drop(id: string, before: string | null): void {
		board.place(id, before);
		onSelect(id);
	}

	function step(id: string, direction: -1 | 1): void {
		const at = ids.indexOf(id) + direction;
		if (at < 0 || at >= ids.length) return;
		board.place(id, ids[direction === 1 ? at + 1 : at] ?? null);
	}

	function openGap(before: string | null): void {
		backRef.current = document.activeElement;
		setGap({ before });
	}

	function closeGap(): void {
		setGap(null);
		if (backRef.current instanceof HTMLElement) backRef.current.focus({ preventScroll: true });
	}

	function addHere(kind: SectionKind): void {
		if (!gap) return;
		onAdd(kind, gap.before);
		setGap(null);
	}

	function onPickerKey(event: KeyboardEvent): void {
		if (event.key !== "Escape") return;
		event.stopPropagation();
		closeGap();
	}

	function landsAt(before: string | null): boolean {
		if (drag) return drag.before === before && drag.id !== before && nextOf(ids, drag.id) !== before;
		return picking !== null && picking.before === before;
	}

	const gapFor = (before: HomeBlock | null): ReactNode => {
		const name = before && sectionTitle(before, abouts[before.id], t);
		return (
			<PreviewGap
				scale={scale}
				end={before === null}
				quiet={drag !== null}
				near={place && (before === null ? nextOf(ids, selected.id) === null : before.id === selected.id || nextOf(ids, selected.id) === before.id)}
				active={landsAt(before?.id ?? null)}
				label={name === null ? t("home.preview.addEnd") : t("home.preview.addBefore", { name })}
				onAdd={(): void => openGap(before?.id ?? null)}
			/>
		);
	};

	return (
		<section aria-label={t("home.builder.preview")} className="min-w-0">
			<div className="mb-2.5 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
				<h2 className="mr-auto text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{t("home.builder.preview")}</h2>
				{lacking && (
					<div className="flex items-center gap-2.5 text-[13px] font-medium text-muted-foreground">
						<span aria-hidden>{t("home.preview.examples")}</span>
						<Switch size="sm" checked={filled} onCheckedChange={setFilled} ariaLabel={t("home.preview.examples")} />
					</div>
				)}
				<Segmented
					size="xs"
					value={view}
					onValueChange={setView}
					aria-label={t("home.preview.view")}
					options={[
						{ value: "place", label: t("home.preview.place") },
						{ value: "close", label: t("home.preview.close") },
					]}
				/>
			</div>
			<div className="relative overflow-hidden rounded-[26px] border border-border bg-background/75 shadow-[inset_0_1px_14px_rgb(0_0_0/0.12)]">
				<div
					ref={frameRef}
					onWheel={hold}
					onTouchMove={hold}
					className={cn(
						"scrollbar-none overflow-x-hidden overflow-y-auto select-none",
						FADE,
						place ? "h-(--window)" : "max-h-(--window)",
						"[--window:clamp(22rem,calc(100dvh-29rem),46rem)]",
					)}
				>
					<div ref={roomRef} style={{ height: ready ? stage.height * scale + TOOLS_ROOM : undefined }} className="relative overflow-hidden">
						{ready && (
							<div
								ref={stageRef}
								style={{ width: room.width / scale, padding: MARGIN, transform: `scale(${scale})` }}
								className="absolute top-0 left-0 flex origin-top-left flex-col gap-11"
							>
								{place && (
									<div aria-hidden inert className="-mb-6 opacity-45">
										<PageHeader title={t("home.title")} mark="家" eyebrow={t(`home.eyebrow.${mode}`)} />
									</div>
								)}
								{shown.map((block, index) => (
									<div key={block.id} data-section={block.id} className="group/section relative">
										<PreviewSection
											block={block}
											place={place}
											scale={scale}
											lit={block.id === selected.id}
											name={sectionTitle(block, abouts[block.id], t)}
											example={filled ? examples[block.id] : undefined}
											pull={drag?.id === block.id ? drag.pull : null}
											onGrab={(event): void => grab(event, block.id)}
											onPick={(): void => {
												if (!dragged()) onSelect(block.id);
											}}
											onStep={(direction): void => step(block.id, direction)}
											onRest={(): void => setRested(block.id)}
										/>
										{place && gapFor(block)}
										{place && index === shown.length - 1 && gapFor(null)}
									</div>
								))}
							</div>
						)}
					</div>
					{/* Room to scroll the last gap up over the list. */}
					{picking && <div aria-hidden className="h-112" />}
				</div>
				<div
					className={cn(
						"pointer-events-none absolute inset-x-0 bottom-3 flex justify-center transition-opacity duration-200",
						(drag || picking) && "opacity-0",
					)}
				>
					<div inert={drag !== null || picking !== null} className="pointer-events-auto">
						<PreviewTools
							block={selected}
							name={sectionTitle(selected, abouts[selected.id], t)}
							onChange={(config): void => board.update(selected.id, config)}
							onRemove={(): void => board.remove(selected.id)}
						/>
					</div>
				</div>
				<AnimatePresence>
					{picking && (
						<m.div
							ref={pickerRef}
							role="dialog"
							aria-label={t("home.preview.addHere")}
							onKeyDown={onPickerKey}
							initial={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
							animate={{ opacity: 1, y: 0 }}
							exit={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
							transition={{ duration: 0.2, ease: "easeOut" }}
							className="absolute inset-x-2 bottom-2 z-40 flex max-h-[62%] flex-col rounded-[20px] border border-border bg-card shadow-[0_-18px_40px_-24px_rgb(0_0_0/0.8)]"
						>
							<div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
								<h3 className="text-[14px] font-semibold">{t("home.preview.addHere")}</h3>
								<button
									type="button"
									title={t("home.preview.closeAdd")}
									aria-label={t("home.preview.closeAdd")}
									onClick={closeGap}
									className={cn(FOCUS_RING, "grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground")}
								>
									<XIcon aria-hidden weight="bold" className="size-3.5" />
								</button>
							</div>
							<div className="overflow-y-auto overscroll-contain px-4 pb-4">
								<AddSection missing mode={mode} blocks={blocks} onAdd={addHere} />
							</div>
						</m.div>
					)}
				</AnimatePresence>
			</div>
			<p role="status" className="mt-2 text-[12.5px] text-pretty text-muted-foreground">
				{rested === selected.id
					? t("home.preview.rests")
					: [place && t("home.preview.how"), lacking && filled && t("home.builder.example")].filter(Boolean).join(" ")}
			</p>
		</section>
	);
}
