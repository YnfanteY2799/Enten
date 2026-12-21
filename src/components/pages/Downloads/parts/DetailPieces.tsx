import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import DetailEmpty from "./DetailEmpty.tsx";
import PieceMap from "./PieceMap.tsx";

import type { MetaFile, PieceMap as PieceMapData, Torrent } from "@/api/Torrents/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type DetailPiecesProps = {
	torrent: Torrent;
	/** `null` while the engine has no map, `undefined` while it was not asked yet. */
	pieces: PieceMapData | null | undefined;
	moving: boolean;
};

/** Share of the largest selected file that could already play from its start, 0 to 1. */
function readyShare(files: ReadonlyArray<MetaFile>, pieces: PieceMapData): number {
	const main = files.filter((file) => file.selected).reduce<MetaFile | null>((best, file) => (best && best.sizeBytes >= file.sizeBytes ? best : file), null);
	const ready = pieces.files.find((file) => file.index === main?.index)?.readyBytes ?? 0;
	return main && main.sizeBytes > 0 ? Math.min(1, ready / main.sizeBytes) : 0;
}

/** What the pointer is on: which pieces, of which file, and whether they are here. */
function describeCell(cell: number, pieces: PieceMapData, files: ReadonlyArray<MetaFile>, t: IntlState["t"]): string {
	const first = cell * pieces.piecesPerCell;
	const last = Math.min(pieces.total, first + pieces.piecesPerCell) - 1;
	const owner = pieces.files.find((file) => last >= file.firstPiece && first < file.endPiece);
	const file = files.find((row) => row.index === owner?.index);
	const share = pieces.cells[cell] ?? 0;
	const state = share >= 100 ? "have" : file?.selected === false ? "skipped" : share > 0 ? "part" : "missing";
	const place = first === last ? t("downloads.pieces.one", { n: first + 1 }) : t("downloads.pieces.range", { from: first + 1, to: last + 1 });
	const name = files.length > 1 && file ? ` · ${file.path.slice(file.path.lastIndexOf("/") + 1)}` : "";
	return `${place} · ${t(`downloads.pieces.state.${state}`)}${name}`;
}

function Fact({ value, label }: { value: string; label: string }): ReactNode {
	return (
		<div className="min-w-0">
			<p className="font-heading text-[22px] leading-none font-bold tracking-tight tabular-nums">{value}</p>
			<p className="mt-1.5 text-[12.5px] leading-tight text-muted-foreground">{label}</p>
		</div>
	);
}

function LegendMark({ className, children }: { className: string; children: ReactNode }): ReactNode {
	return (
		<span className="inline-flex items-center gap-1.5 whitespace-nowrap">
			<span aria-hidden className={className} />
			{children}
		</span>
	);
}

const MARK = "size-2.5 rounded-[2px]";
/** The same four prints as in the map, drawn with CSS. */
const DOTS = "bg-[radial-gradient(currentColor_1px,transparent_1px)] bg-size-[4px_4px]";

/**
 * The pieces of a download as a dithered map: what is here, what can already play, and what comes next.
 *
 * @example
 * ```tsx
 * <DetailPieces moving torrent={torrent} pieces={details?.pieces} />
 * ```
 */
export default function DetailPieces({ torrent, pieces, moving }: DetailPiecesProps): ReactNode {
	// State
	const [marked, setMarked] = useState<number | null>(null);

	// Hooks
	const t = useT();

	if (!pieces || pieces.total === 0) return <DetailEmpty>{t(torrent.completedAt === null ? "downloads.pieces.none" : "downloads.pieces.allHere")}</DetailEmpty>;

	// Constants
	const summary = t("downloads.pieces.summary", { have: pieces.have, total: pieces.total });
	const hasSkipped = torrent.files.some((file) => !file.selected);
	const readout = marked !== null && marked < pieces.cells.length ? describeCell(marked, pieces, torrent.files, t) : null;

	return (
		<div className="flex flex-col gap-4">
			<div className="grid grid-cols-3 gap-4">
				<Fact value={`${pieces.have} / ${pieces.total}`} label={t("downloads.pieces.here")} />
				<Fact value={`${Math.floor(readyShare(torrent.files, pieces) * 100)}%`} label={t("downloads.pieces.ready")} />
				<Fact value={formatSizeBytes(pieces.pieceBytes)} label={t("downloads.pieces.size")} />
			</div>
			<div className="rounded-2xl border border-border/70 bg-card/60 p-4">
				<PieceMap map={pieces} files={torrent.files} moving={moving} label={summary} marked={readout === null ? null : marked} onMark={setMarked} />
				<p className="mt-3.5 min-h-[1lh] truncate text-[12.5px] text-foreground/80 tabular-nums">{readout ?? t("downloads.pieces.hover")}</p>
			</div>
			<div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[12.5px] text-muted-foreground">
				<LegendMark className={`${MARK} bg-primary`}>{t("downloads.pieces.legend.ready")}</LegendMark>
				<LegendMark className={`${MARK} bg-primary/25 text-primary ${DOTS}`}>{t("downloads.pieces.legend.have")}</LegendMark>
				<LegendMark className={`${MARK} text-foreground/45 ${DOTS}`}>{t("downloads.pieces.legend.missing")}</LegendMark>
				{hasSkipped && (
					<LegendMark className={`${MARK} bg-[repeating-linear-gradient(135deg,currentColor_0_1px,transparent_1px_4px)] text-foreground/45`}>
						{t("downloads.pieces.legend.skipped")}
					</LegendMark>
				)}
			</div>
			<p className="px-1 text-[12.5px] leading-relaxed text-muted-foreground">{t("downloads.pieces.order")}</p>
		</div>
	);
}
