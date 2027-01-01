import { useEffect, useEffectEvent, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { DotsSixVerticalIcon, PlusIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HomeSection from "./HomeSection.tsx";
import { GAPS, useHomeDesign } from "../utils/design.ts";
import { m } from "motion/react";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { Pull } from "../utils/usePreviewDrag.ts";

/** A label that keeps its size while everything around it is scaled down. */
function Tag({ scale, hero, dim, children }: { scale: number; hero: boolean; dim: boolean; children: ReactNode }): ReactNode {
	return (
		<span
			style={{ transform: `scale(${1 / scale})` }}
			className={cn(
				"pointer-events-none absolute z-10 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] leading-none font-semibold whitespace-nowrap text-foreground transition-opacity duration-300",
				dim && "opacity-45 group-hover/section:opacity-90",
				hero ? "top-5 left-6 origin-top-left" : "top-0 right-0 origin-top-right",
			)}
		>
			{children}
		</span>
	);
}

type PreviewGapProps = {
	scale: number;
	/** Under the last section instead of over this one. */
	end?: boolean;
	/** The section shares its row: the room is at its left. */
	beside?: boolean;
	/** A section lands here: one being dragged, or the one you are picking. */
	active: boolean;
	/** Something is being dragged: only the line matters now. */
	quiet: boolean;
	/** Beside the lit section: the + shows by itself, so it is found. */
	near: boolean;
	label: string;
	onAdd: () => void;
};

/** A gap is as wide as this at least, over the edges of its neighbours: the narrow ones of a tray could not be pressed. */
const LEAST_GAP = 26;

/** The room between two sections: a line where a dragged one lands, and a + to add one right there. */
export function PreviewGap({ scale, end = false, beside = false, active, quiet, near, label, onAdd }: PreviewGapProps): ReactNode {
	// Constants
	const { across, down } = GAPS[useHomeDesign()];
	const gap = beside ? across : down;
	const size = Math.max(LEAST_GAP, gap);
	/** Its middle is the middle of the gap. */
	const out = -(gap + size) / 2;

	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			onClick={onAdd}
			style={beside ? { left: out, width: size } : { [end ? "bottom" : "top"]: out, height: size }}
			className={cn(
				"group/gap absolute z-30 flex cursor-pointer items-center justify-center outline-none",
				beside ? "inset-y-0" : "inset-x-0",
				quiet && "pointer-events-none",
			)}
		>
			<span
				style={beside ? { width: 2 / scale } : { height: 2 / scale }}
				className={cn(
					beside ? "h-full" : "w-full",
					"rounded-full bg-primary transition-opacity duration-200",
					active ? "opacity-100" : "opacity-0 group-hover/gap:opacity-60 group-focus-visible/gap:opacity-100",
				)}
			/>
			<span
				style={{ transform: `translate(-50%, -50%) scale(${1 / scale})` }}
				className={cn(
					// The grip of the lit one is halfway down.
					beside ? "top-1/5" : "top-1/2",
					"absolute left-1/2 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity duration-200",
					quiet
						? "opacity-0"
						: active
							? "opacity-100"
							: near
								? "opacity-70 group-hover/gap:opacity-100"
								: "opacity-0 group-hover/gap:opacity-100 group-focus-visible/gap:opacity-100 pointer-coarse:opacity-60",
				)}
			>
				<PlusIcon aria-hidden weight="bold" className="size-3.5" />
			</span>
		</button>
	);
}

type PreviewRoomProps = {
	scale: number;
	label: string;
	/** What is being picked goes here. */
	active: boolean;
	quiet: boolean;
	onAdd: () => void;
	className: string;
};

/** The room left at the end of a row, only drawn while Home is being arranged: press it to put something there. */
export function PreviewRoom({ scale, label, active, quiet, onAdd, className }: PreviewRoomProps): ReactNode {
	return (
		<button
			type="button"
			onClick={onAdd}
			style={{ fontSize: 12.5 / scale, borderWidth: 1.5 / scale }}
			className={cn(
				"flex min-h-40 cursor-pointer flex-col items-center justify-center gap-[0.6em] rounded-[24px] border-dashed p-6 text-center font-medium text-balance outline-none",
				"transition-colors duration-200 focus-visible:border-ring",
				active
					? "border-primary bg-primary/10 text-foreground"
					: "border-foreground/25 text-muted-foreground hover:border-primary/70 hover:bg-primary/5 hover:text-foreground",
				quiet && "pointer-events-none opacity-50",
				className,
			)}
		>
			<PlusIcon aria-hidden weight="bold" className="size-[1.2em]" />
			{label}
		</button>
	);
}

type PreviewSectionProps = {
	block: HomeBlock;
	/** Its number on the page (`partOf`). */
	part: number;
	name: string;
	/** It is the one being set up: its cards answer to the pointer. */
	lit: boolean;
	/** On its Home, among the others: it can be picked and moved. */
	place: boolean;
	/** It shares its row: its frame stays clear of its neighbours. */
	beside: boolean;
	scale: number;
	example: ReadonlyArray<HomeBlockItem> | undefined;
	/** It is being dragged. */
	pull: Pull | null;
	onGrab: (event: PointerEvent) => void;
	onPick: () => void;
	/** One place earlier or later, from the keyboard. */
	onStep: (direction: -1 | 1) => void;
	/** A link or button was pressed that does nothing here. */
	onRest: () => void;
};

/**
 * One section in the live preview: press it to pick it, drag it to move it. The lit one is alive: its row scrolls, Spotlight turns and cards
 * lift under the pointer. What leaves the page or starts a download rests, or arranging Home would take you away from it.
 *
 * Trap: a control inside a section works here only with `data-looks` on it or around it. Give it only to what changes nothing but the view.
 *
 * @example
 * ```tsx
 * <PreviewSection place lit beside={false} block={block} part={1} name={name} scale={0.6} example={undefined} pull={null} onGrab={grab} onPick={pick} onStep={step} onRest={rest} />
 * ```
 */
export default function PreviewSection(props: PreviewSectionProps): ReactNode {
	// Props
	const { block, part, name, lit, place, beside, scale, example, pull, onGrab, onPick, onStep, onRest } = props;

	// State
	const [near, setNear] = useState<boolean>(false);

	// Refs
	const inside = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();

	// Constants
	const hidden = block.config.hidden === true;
	const hero = block.type === "hero";
	const drag = t("home.preview.drag", { name });
	const { across, down } = GAPS[useHomeDesign()];
	/** How far its frame stands off: clear of its neighbours, and never further than the original has it. */
	const off = Math.min(beside ? 10 : 20, across / 2, down / 2);

	// Memoized Functions
	/** Enter and Space on a control come as a click, too, so this stops the keyboard as well. */
	const guard = useEffectEvent((event: MouseEvent): void => {
		const control = event.target instanceof Element ? event.target.closest("a, button") : null;
		if (!control || control.closest("[data-looks]")) return;
		event.preventDefault();
		event.stopPropagation();
		onRest();
	});

	// Effects
	useEffect(() => {
		const element = inside.current;
		// On the way down, before the control itself hears it.
		element?.addEventListener("click", guard, true);
		return (): void => element?.removeEventListener("click", guard, true);
	}, []);

	return (
		<div
			// It shrinks toward the pointer, or a tall one hides where it would land.
			style={pull === null ? undefined : { translate: `${pull.across}px ${pull.by}px`, scale: "0.6", transformOrigin: pull.origin }}
			className={cn("relative h-full transition-[scale] duration-200 ease-out motion-reduce:transition-none", pull !== null && "z-40 cursor-grabbing")}
		>
			{pull !== null && <div aria-hidden className="absolute -inset-5 rounded-[36px] bg-card shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]" />}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: it only stops what is pressed inside it. */}
			<div
				ref={inside}
				inert={!lit || pull !== null}
				onDragStart={(event): void => event.preventDefault()}
				className={cn(
					"relative h-full transition-opacity duration-300",
					pull !== null ? "opacity-100" : !lit ? "opacity-40 group-hover/section:opacity-80" : hidden && "opacity-55",
				)}
			>
				{/* Another layout fades in, so the change is seen and not only its result. */}
				<m.div
					key={`${block.config.layout} ${block.config.width}`}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ duration: 0.35, ease: "easeOut" }}
					className="h-full"
				>
					<HomeSection quiet block={block} part={part} example={example} />
				</m.div>
			</div>
			{hidden ? (
				<Tag scale={scale} hero={hero} dim={false}>
					{t("home.builder.hidden")}
				</Tag>
			) : (
				example !== undefined && (
					<Tag scale={scale} hero={hero} dim={!lit}>
						{t("home.ready.example")}
					</Tag>
				)
			)}
			{place && (
				<>
					{/* The same button once it is lit, so the keyboard keeps its place. It lets the pointer through to the cards then. */}
					<button
						type="button"
						aria-current={lit}
						title={lit ? undefined : t("home.edit.settings", { name })}
						aria-label={t("home.edit.settings", { name })}
						onClick={onPick}
						// A finger scrolls the window; it drags by the grip.
						onPointerDown={(event): void => {
							if (event.pointerType !== "touch") onGrab(event);
						}}
						style={{ outlineWidth: 2 / scale, inset: -off, borderRadius: 18 + off }}
						className={cn(
							"absolute outline-transparent transition-[outline-color] duration-300",
							hidden ? "outline-dashed" : "outline-solid",
							lit ? "pointer-events-none" : "cursor-grab hover:outline-foreground/25 focus-visible:outline-ring active:cursor-grabbing",
							lit && (near ? "outline-primary" : "outline-primary/75"),
						)}
					/>
					{lit && (
						<button
							type="button"
							title={drag}
							aria-label={drag}
							onPointerDown={onGrab}
							onPointerEnter={(): void => setNear(true)}
							onPointerLeave={(): void => setNear(false)}
							onKeyDown={(event): void => {
								const back = event.key === "ArrowUp" || event.key === "ArrowLeft";
								if (!back && event.key !== "ArrowDown" && event.key !== "ArrowRight") return;
								event.preventDefault();
								onStep(back ? -1 : 1);
							}}
							style={{ transform: `translate(-50%, -50%) scale(${1 / scale})`, left: -off }}
							// Over the gap: beside others, that one lies along the same edge.
							className="absolute top-1/2 z-31 grid h-10 w-6 cursor-grab touch-none place-items-center rounded-full border border-primary/60 bg-card text-primary shadow-[0_8px_20px_-10px_rgb(0_0_0/0.7)] outline-none focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
						>
							<DotsSixVerticalIcon aria-hidden weight="bold" className="size-4" />
						</button>
					)}
				</>
			)}
		</div>
	);
}
