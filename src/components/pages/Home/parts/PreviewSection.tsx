import { useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { DotsSixVerticalIcon, PlusIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import HomeSection from "./HomeSection.tsx";
import { m } from "motion/react";

import type { Pull } from "../utils/usePreviewDrag.ts";
import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";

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
	/** A section lands here: one being dragged, or the one you are picking. */
	active: boolean;
	/** Something is being dragged: only the line matters now. */
	quiet: boolean;
	/** Beside the lit section: the + shows by itself, so it is found. */
	near: boolean;
	label: string;
	onAdd: () => void;
};

/** The room between two sections: a line where a dragged one lands, and a + to add one right there. */
export function PreviewGap({ scale, end = false, active, quiet, near, label, onAdd }: PreviewGapProps): ReactNode {
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			onClick={onAdd}
			className={cn(
				"group/gap absolute inset-x-0 z-30 flex h-11 cursor-pointer items-center outline-none",
				end ? "-bottom-11" : "-top-11",
				quiet && "pointer-events-none",
			)}
		>
			<span
				style={{ height: 2 / scale }}
				className={cn(
					"w-full rounded-full bg-primary transition-opacity duration-200",
					active ? "opacity-100" : "opacity-0 group-hover/gap:opacity-60 group-focus-visible/gap:opacity-100",
				)}
			/>
			<span
				style={{ transform: `translate(-50%, -50%) scale(${1 / scale})` }}
				className={cn(
					"absolute top-1/2 left-1/2 grid size-6 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity duration-200",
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

type PreviewSectionProps = {
	block: HomeBlock;
	name: string;
	/** It is the one being set up: its cards answer to the pointer. */
	lit: boolean;
	/** On its Home, among the others: it can be picked and moved. */
	place: boolean;
	scale: number;
	example: ReadonlyArray<HomeBlockItem> | undefined;
	/** It is being dragged. */
	pull: Pull | null;
	onGrab: (event: PointerEvent) => void;
	onPick: () => void;
	/** One place up or down, from the keyboard. */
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
 * <PreviewSection place lit block={block} name={name} scale={0.6} example={undefined} pull={null} onGrab={grab} onPick={pick} onStep={step} onRest={rest} />
 * ```
 */
export default function PreviewSection(props: PreviewSectionProps): ReactNode {
	// Props
	const { block, name, lit, place, scale, example, pull, onGrab, onPick, onStep, onRest } = props;

	// State
	const [near, setNear] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const hidden = block.config.hidden === true;
	const hero = block.type === "hero";
	const drag = t("home.preview.drag", { name });

	// Functions
	function guard(event: MouseEvent): void {
		const control = event.target instanceof Element ? event.target.closest("a, button") : null;
		if (!control || control.closest("[data-looks]")) return;
		event.preventDefault();
		event.stopPropagation();
		onRest();
	}

	return (
		<div
			// It shrinks toward the pointer, or a tall one hides where it would land.
			style={pull === null ? undefined : { translate: `0 ${pull.by}px`, scale: "0.6", transformOrigin: pull.origin }}
			className={cn("relative transition-[scale] duration-200 ease-out motion-reduce:transition-none", pull !== null && "z-40 cursor-grabbing")}
		>
			{pull !== null && <div aria-hidden className="absolute -inset-5 rounded-[36px] bg-card shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]" />}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: it only stops what is pressed inside it. */}
			<div
				inert={!lit || pull !== null}
				onClickCapture={guard}
				onDragStart={(event): void => event.preventDefault()}
				className={cn(
					"relative transition-opacity duration-300",
					pull !== null ? "opacity-100" : !lit ? "opacity-40 group-hover/section:opacity-80" : hidden && "opacity-55",
				)}
			>
				{/* Another layout fades in, so the change is seen and not only its result. */}
				<m.div key={block.config.layout} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, ease: "easeOut" }}>
					<HomeSection quiet block={block} example={example} />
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
						style={{ outlineWidth: 2 / scale }}
						className={cn(
							"absolute -inset-5 rounded-[36px] outline-transparent transition-[outline-color] duration-300",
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
								if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
								event.preventDefault();
								onStep(event.key === "ArrowUp" ? -1 : 1);
							}}
							style={{ transform: `translate(-50%, -50%) scale(${1 / scale})` }}
							className="absolute top-1/2 -left-5 z-20 grid h-10 w-6 cursor-grab touch-none place-items-center rounded-full border border-primary/60 bg-card text-primary shadow-[0_8px_20px_-10px_rgb(0_0_0/0.7)] outline-none focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
						>
							<DotsSixVerticalIcon aria-hidden weight="bold" className="size-4" />
						</button>
					)}
				</>
			)}
		</div>
	);
}
