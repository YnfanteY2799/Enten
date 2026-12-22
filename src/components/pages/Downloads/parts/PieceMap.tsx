import { paintPieces, pieceBlocks, pieceGrid } from "../utils/pieceMap.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useRef, type PointerEvent, type ReactNode } from "react";
import useCells from "@/components/ui/dither/useCells.ts";

import type { MetaFile, PieceMap as PieceMapData } from "@/api/Torrents/index.ts";

type PieceMapProps = {
	map: PieceMapData;
	files: ReadonlyArray<MetaFile>;
	/** Something is arriving right now. */
	moving: boolean;
	label: string;
	/** The block under the pointer, by cell index. */
	marked: number | null;
	onMark: (cell: number | null) => void;
};

/** Seconds a block shines after it arrived. */
const SHINE_SECS = 1.1;

/**
 * Every piece of a torrent as a small dithered block. New ones light up when they land, and the ones being fetched next blink.
 *
 * @example
 * ```tsx
 * <PieceMap moving map={pieces} files={torrent.files} label="466 of 716 pieces" marked={marked} onMark={setMarked} />
 * ```
 */
export default function PieceMap({ map, files, moving, label, marked, onMark }: PieceMapProps): ReactNode {
	// Refs
	const paperRef = useRef<HTMLSpanElement>(null);
	const stateRef = useRef<{ time: number; seen: ReadonlyArray<number> | null; fresh: Map<number, number> }>({ time: 0, seen: null, fresh: new Map() });

	// Hooks
	const { hostRef, cols, cell } = useCells(2);

	// Constants
	const grid = pieceGrid(map.cells.length, cols);
	const blocks = pieceBlocks(map, files);
	const step = grid.block + grid.gap;
	const rows = Math.max(1, grid.lines * step - grid.gap);

	// Dependant Hooks
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		still: !moving,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!paperRef.current) return;
			const state = stateRef.current;
			state.time += elapsed;
			for (const [index, shine] of state.fresh) {
				if (elapsed === 0 || shine <= elapsed / SHINE_SECS) state.fresh.delete(index);
				else state.fresh.set(index, shine - elapsed / SHINE_SECS);
			}
			if (state.seen !== map.cells) {
				const seen = state.seen;
				for (const [index, share] of map.cells.entries()) {
					if (seen !== null && elapsed > 0 && share > (seen[index] ?? 0)) state.fresh.set(index, 1);
				}
				state.seen = map.cells;
			}
			paintPieces(image, {
				grid,
				blocks,
				moving,
				time: state.time,
				fresh: state.fresh,
				ink: rgb(getComputedStyle(canvas).color),
				paper: rgb(getComputedStyle(paperRef.current).color),
			});
		},
	});

	// Functions
	function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
		const box = event.currentTarget.getBoundingClientRect();
		const column = Math.floor((event.clientX - box.left) / (step * cell));
		const index = Math.floor((event.clientY - box.top) / (step * cell)) * grid.perRow + column;
		onMark(column < grid.perRow && index >= 0 && index < map.cells.length ? index : null);
	}

	return (
		<div
			role="img"
			ref={hostRef}
			aria-label={label}
			onPointerMove={onPointerMove}
			onPointerLeave={(): void => onMark(null)}
			className="relative w-full cursor-crosshair overflow-hidden"
			style={{ height: rows * cell }}
		>
			<span ref={paperRef} hidden className="text-foreground" />
			<canvas ref={canvasRef} className="absolute top-0 left-0 text-primary [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			{marked !== null && (
				<span
					className="pointer-events-none absolute rounded-[2px] outline-2 outline-foreground"
					style={{
						width: grid.block * cell,
						height: grid.block * cell,
						left: (marked % grid.perRow) * step * cell,
						top: Math.floor(marked / grid.perRow) * step * cell,
					}}
				/>
			)}
		</div>
	);
}
