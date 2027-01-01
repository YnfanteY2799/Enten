import { cardOf, holdsReleases, isOrdered } from "../utils/catalog.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { PlayIcon } from "@phosphor-icons/react";
import { shapeOf } from "../utils/looks.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/** Ink dots that thin out toward the top, like the prints of the dithered covers. */
const INK =
	"bg-[radial-gradient(currentColor_0.9px,transparent_1.1px)] bg-size-[5px_5px] text-primary/45 [mask-image:linear-gradient(to_top,black,transparent_85%)]";
const FRAME = "relative block shrink-0 overflow-hidden border border-dashed border-foreground/20 bg-foreground/[0.02]";

function Ink({ className }: { className?: string }): ReactNode {
	return <span className={cn("absolute inset-x-0 bottom-0 h-full", INK, className)} />;
}

function Line({ className }: { className: string }): ReactNode {
	return <span className={cn("block h-1.5 rounded-full bg-foreground/12", className)} />;
}

/** Enough of each to run out of the drawing. */
const PIECES = { poster: 9, spine: 18, banner: 4, info: 4, minimal: 5 } as const;

/** What it holds one of, at the height of the drawing. */
function Piece({ block, index }: { block: HomeBlock; index: number }): ReactNode {
	// Constants
	const { type } = block;
	const style = shapeOf(cardOf(block));

	switch (style) {
		case "spine":
			return (
				<span className={cn(FRAME, "w-6 self-end rounded-t-[5px]", ["h-full", "h-11/12", "h-5/6"][index % 3])}>
					<Ink />
				</span>
			);
		case "minimal":
			return (
				<span className="flex w-28 shrink-0 flex-col gap-2 self-center">
					<span className="h-0.5 bg-primary/45" />
					<Line className="h-2 w-4/5" />
					<Line className="w-1/2" />
				</span>
			);
		case "info":
			return (
				<span className={cn(FRAME, "flex h-16 w-48 items-center gap-3 self-center rounded-[16px] px-2.5")}>
					<span className="relative h-11 w-8 shrink-0 overflow-hidden rounded-xl border border-foreground/15">
						<Ink />
					</span>
					<span className="flex flex-1 flex-col gap-2">
						<Line className="w-4/5" />
						<Line className="w-1/2" />
					</span>
				</span>
			);
		case "banner":
			return (
				<span className={cn(FRAME, "grid aspect-video h-full place-items-center rounded-[16px]")}>
					<Ink />
					{index === 0 && <PlayIcon weight="fill" className="relative size-5 text-primary/70" />}
					{type === "continue" && (
						<span className="absolute inset-x-0 bottom-0 h-1 bg-foreground/10">
							<span className="block h-full bg-primary/60" style={{ width: `${62 - index * 22}%` }} />
						</span>
					)}
				</span>
			);
		default: {
			const stacked = type === "unread_volumes";
			return (
				<span className={cn("relative block aspect-2/3 h-full shrink-0", stacked && "pt-2")}>
					{stacked && <span className="absolute inset-x-2 top-0 h-4 rounded-t-[10px] bg-foreground/10" />}
					<span className={cn(FRAME, "block size-full rounded-[12px]")}>
						<Ink />
						{isOrdered(type) && (
							<span className="absolute top-0 left-0 grid size-6 place-items-center rounded-br-[10px] bg-card font-heading text-[13px] leading-none font-bold text-primary/70">
								{index + 1}
							</span>
						)}
					</span>
				</span>
			);
		}
	}
}

/** Rows of a list, and the hours of a day where the section is about today. */
function Rows({ hours }: { hours: boolean }): ReactNode {
	return (
		<span className="flex h-full min-w-60 flex-1 flex-col justify-between">
			{[0, 1, 2].map((index) => (
				<span key={index} className="relative flex flex-1 items-center gap-3">
					{hours && (
						<span className="relative grid h-full w-2.5 shrink-0 place-items-center">
							<span className={cn("absolute w-px bg-foreground/15", index === 0 ? "top-1/2" : "top-0", index === 2 ? "bottom-1/2" : "bottom-0")} />
							<span className={cn("relative size-2 rounded-full", index === 0 ? "bg-primary/70" : "bg-card ring-2 ring-primary/50 ring-inset")} />
						</span>
					)}
					<span className={cn(FRAME, "size-6 rounded-[7px]")}>
						<Ink />
					</span>
					<Line className={["w-3/5", "w-2/5", "w-1/2"][index] ?? "w-1/2"} />
				</span>
			))}
		</span>
	);
}

const LINES = [
	{ id: 1, width: "w-3/5" },
	{ id: 2, width: "w-2/5" },
	{ id: 3, width: "w-1/2" },
	{ id: 4, width: "w-2/3" },
	{ id: 5, width: "w-2/5" },
	{ id: 6, width: "w-3/5" },
	{ id: 7, width: "w-1/2" },
	{ id: 8, width: "w-2/5" },
] as const;

/** Two columns of lines, each a name and its facts. */
function Lines(): ReactNode {
	return (
		<span className="grid h-full min-w-60 flex-1 grid-cols-2 items-center gap-x-8">
			{LINES.map(({ id, width }) => (
				<span key={id} className="flex items-center gap-2">
					<Line className={width} />
					<span className="h-1 flex-1 bg-[radial-gradient(currentColor_0.7px,transparent_0.9px)] bg-size-[5px_4px] text-foreground/25" />
					<Line className="w-6" />
				</span>
			))}
		</span>
	);
}

/** One large, and small ones beside it. */
function Large(): ReactNode {
	return (
		<>
			<span className={cn(FRAME, "h-full flex-2 rounded-[16px]")}>
				<Ink />
			</span>
			<span className="flex h-full min-w-28 flex-1 flex-col gap-1.5">
				{["w-3/5", "w-2/5", "w-1/2"].map((width) => (
					<span key={width} className={cn(FRAME, "flex flex-1 items-center gap-2 rounded-xl pr-2")}>
						<span className="relative h-full w-4 border-r border-foreground/15">
							<Ink />
						</span>
						<Line className={width} />
					</span>
				))}
			</span>
		</>
	);
}

/** Covers beside their numeral. */
function Places(): ReactNode {
	return [1, 2, 3].map((place) => (
		<span key={place} className="flex h-full min-w-32 flex-1 items-end">
			<span className="font-heading text-[4.5rem] leading-[0.76] font-bold text-primary/35">{place}</span>
			<span className={cn(FRAME, "-ml-2 aspect-2/3 h-full rounded-[10px] bg-card")}>
				<Ink />
			</span>
		</span>
	));
}

/** Seven days, a few with something on them. */
function Days(): ReactNode {
	return [0, 1, 2, 3, 4, 5, 6].map((day) => (
		<span key={day} className={cn(FRAME, "flex h-full min-w-10 flex-1 flex-col gap-1.5 rounded-[12px] p-1.5", day === 6 && "border-primary/45")}>
			<Line className="w-3" />
			{day % 3 === 0 && (
				<span className="relative block flex-1 overflow-hidden rounded-[7px]">
					<Ink />
				</span>
			)}
		</span>
	));
}

/** One cover, and the edges of the ones behind it. */
function Fan(): ReactNode {
	return (
		<>
			<span className="flex h-full shrink-0">
				{[0, 1, 2, 3, 4].map((depth) => (
					<span key={depth} style={{ zIndex: 5 - depth }} className={cn(FRAME, "aspect-2/3 h-full rounded-[12px] bg-card", depth > 0 && "-ml-9")}>
						<Ink />
					</span>
				))}
			</span>
			<span className="flex flex-1 flex-col justify-center gap-2.5 pl-3">
				<Line className="h-2.5 w-2/5" />
				<Line className="w-1/4" />
			</span>
		</>
	);
}

/** Covers edge to edge. */
function Tiles(): ReactNode {
	return (
		<span className="flex h-full flex-1 gap-0.5 overflow-hidden rounded-[14px]">
			{[0, 1, 2, 3, 4, 5, 6, 7].map((tile) => (
				<span key={tile} className={cn(FRAME, "h-full min-w-10 flex-1")}>
					<Ink />
				</span>
			))}
		</span>
	);
}

function Shape({ block }: { block: HomeBlock }): ReactNode {
	// Constants
	const pieces = Array.from({ length: PIECES[shapeOf(cardOf(block))] }, (_, index) => index).map((index) => <Piece key={index} block={block} index={index} />);

	switch (block.config.layout) {
		case "timeline":
			return <Rows hours />;
		case "list":
			return holdsReleases(block.type) ? pieces : <Rows hours={false} />;
		case "compact":
			return <Lines />;
		case "feature":
			return <Large />;
		case "ranked":
			return <Places />;
		case "week":
			return <Days />;
		case "deck":
			return <Fan />;
		case "mosaic":
			return <Tiles />;
		default:
			return pieces;
	}
}

/**
 * The outline of what a section will hold, in its own look: wide pictures for *Continue*, covers with their place for the plan, the hours
 * of today, tickets for downloads. It stands still: a shape that moves means loading.
 *
 * Trap: decorative. Give it a height, and say beside it what the section is waiting for.
 *
 * @example
 * ```tsx
 * <EmptyShape block={block} className="h-20" />
 * ```
 */
export default function EmptyShape({ block, className }: { block: HomeBlock; className?: string }): ReactNode {
	return (
		<span aria-hidden className={cn("flex gap-2.5 overflow-hidden", className)}>
			<Shape block={block} />
		</span>
	);
}
