import { ditherAt, putCell, scatter, type Rgb } from "@/components/ui/dither/dither.ts";

import type { MetaFile, PieceMap } from "@/api/Torrents/index.ts";

/** How the blocks are laid out, in dither cells. */
export type PieceGrid = { block: number; gap: number; perRow: number; lines: number };

/** What each block is. A block is one cell of the engine's `PieceMap`: one piece, or a few of them in a long torrent. */
export type PieceBlocks = {
	/** 0 to 1: how much of it is here. */
	share: Array<number>;
	/** Here, with nothing missing before it in its file: a player could already read up to this point. */
	ready: Array<boolean>;
	/** Only belongs to files that are not selected, so it never arrives. */
	skipped: Array<boolean>;
	/** The blocks being fetched next: the first gap of every file that is still arriving. */
	next: ReadonlySet<number>;
};

/** Cells the map may be tall before its blocks get smaller. */
const MAX_HEIGHT = 132;
const BLOCKS = [14, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2];

/** The largest blocks that fit `count` of them into the width without making the map too tall. */
export function pieceGrid(count: number, cols: number): PieceGrid {
	let grid: PieceGrid = { block: 2, gap: 1, perRow: 1, lines: count };
	for (const block of BLOCKS) {
		const perRow = Math.max(1, Math.floor((cols + 1) / (block + 1)));
		grid = { block, gap: 1, perRow, lines: Math.ceil(count / perRow) };
		if (grid.lines * (block + 1) - 1 <= MAX_HEIGHT) break;
	}
	return grid;
}

/** Reads the engine's map into blocks that can be drawn. */
export function pieceBlocks(map: PieceMap, files: ReadonlyArray<MetaFile>): PieceBlocks {
	const count = map.cells.length;
	const blocks = { share: map.cells.map((percent) => percent / 100), ready: Array<boolean>(count).fill(false), skipped: Array<boolean>(count).fill(true) };
	const next = new Set<number>();
	const wanted = new Set(files.filter((file) => file.selected).map((file) => file.index));
	for (const span of map.files) {
		if (!wanted.has(span.index)) continue;
		const from = Math.floor(span.firstPiece / map.piecesPerCell);
		const to = Math.ceil(span.endPiece / map.piecesPerCell);
		let whole = true;
		for (let i = from; i < to; i++) {
			blocks.skipped[i] = false;
			if (whole && (blocks.share[i] ?? 0) < 1) {
				whole = false;
				next.add(i);
			}
			if (whole) blocks.ready[i] = true;
		}
	}
	return { ...blocks, next };
}

type PiecePrint = {
	grid: PieceGrid;
	blocks: PieceBlocks;
	/** 1 the moment a block arrives, then down to 0. By block index. */
	fresh: ReadonlyMap<number, number>;
	/** Something is arriving: the next blocks blink. */
	moving: boolean;
	time: number;
	ink: Rgb;
	paper: Rgb;
};

/**
 * Prints the map, one dithered block per piece. Solid ink can already play, half-tone ink is here but waits for what comes before it, dots are
 * still missing, and hatching is never fetched.
 */
export function paintPieces(image: ImageData, { grid, blocks, fresh, moving, time, ink, paper }: PiecePrint): void {
	const { block, gap, perRow } = grid;
	const step = block + gap;
	const lastCell = block - 1;
	image.data.fill(0);
	for (let i = 0; i < blocks.share.length; i++) {
		const left = (i % perRow) * step;
		const top = Math.floor(i / perRow) * step;
		const share = blocks.share[i] ?? 0;
		const shine = fresh.get(i) ?? 0;
		const blink = moving && blocks.next.has(i) ? 0.3 + 0.3 * Math.sin(time * 4.5 + i) : 0;
		for (let dy = 0; dy < block; dy++) {
			for (let dx = 0; dx < block; dx++) {
				if (block > 5 && (dx === 0 || dx === lastCell) && (dy === 0 || dy === lastCell)) continue;
				const x = left + dx;
				const y = top + dy;
				const threshold = ditherAt(x, y);
				if (Math.max(share, blink) > threshold) {
					const wave = moving ? 0.5 * Math.sin(x * 0.11 + y * 0.2 - time * 1.6) : 0;
					const solid = blocks.ready[i] === true ? 0.96 - Math.max(0, wave) * 0.7 : 0.4;
					// A block that just landed lights up and then settles.
					if (shine > 0 && scatter(x * 31 + y * 17) < shine) putCell(image, x, y, paper, 235);
					else putCell(image, x, y, ink, solid > threshold ? 255 : 105);
				} else if (blocks.skipped[i] === true) {
					if ((dx + dy) % 4 === 0) putCell(image, x, y, paper, 52);
				} else if (threshold < 0.22) putCell(image, x, y, paper, 92);
			}
		}
	}
}
