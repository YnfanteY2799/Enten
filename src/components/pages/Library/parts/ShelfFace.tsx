import "../library.css";

import { roomFor } from "../utils/choices.ts";
import { faceStyle } from "../utils/face.ts";
import WaterlineFace from "./faces/WaterlineFace.tsx";
import CatalogueFace from "./faces/CatalogueFace.tsx";
import UprightFace from "./faces/UprightFace.tsx";
import PosterFace from "./faces/PosterFace.tsx";
import TicketFace from "./faces/TicketFace.tsx";
import DepthFace from "./faces/DepthFace.tsx";
import PrintFace from "./faces/PrintFace.tsx";
import SpineFace from "./faces/SpineFace.tsx";
import TideFace from "./faces/TideFace.tsx";
import EnsoFace from "./faces/EnsoFace.tsx";
import BookFace from "./faces/BookFace.tsx";
import FoilFace from "./faces/FoilFace.tsx";
import ObiFace from "./faces/ObiFace.tsx";
import RowFace from "./faces/RowFace.tsx";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ComponentType, ReactNode } from "react";

/** `show`: what is picked and has room on this card. `badge`: whether it says how many wait. */
export type FaceProps = { item: LibraryItem; compact: boolean; show: ReadonlyArray<LibraryShow>; badge: boolean };

type ShelfFaceProps = {
	item: LibraryItem;
	look: LibraryCard;
	layout: LibraryLayout;
	show: ReadonlyArray<LibraryShow>;
	badge: boolean;
	/** How many parts of a story it stands for. Only a line of the list says it by itself: see `StackMark`. */
	parts?: number;
};

const FACES: Record<LibraryCard, ComponentType<FaceProps>> = {
	poster: PosterFace,
	obi: ObiFace,
	spine: SpineFace,
	ticket: TicketFace,
	catalogue: CatalogueFace,
	upright: UprightFace,
	print: PrintFace,
	depth: DepthFace,
	foil: FoilFace,
	waterline: WaterlineFace,
	tide: TideFace,
	book: BookFace,
	enso: EnsoFace,
};

/**
 * What a card looks like (F172, D-80), without what it does: the shelf, *Cards* and *Edit cards* draw the same one.
 *
 * To add a style: its face here, its name in `LibraryCard` and in Rust, its room in `choices.ts`, its grid in `grids.ts`, its drawing in
 * `library.css`, and `library.card.*` in both locales.
 *
 * Trap: what moves under the pointer does so inside a link (`a:hover > .lib-card`), so a sample in a button stands still.
 *
 * @example
 * ```tsx
 * <ShelfFace item={item} look="ticket" layout="grid" show={["next", "progress"]} badge />
 * ```
 */
export default function ShelfFace({ item, look, layout, show, badge, parts }: ShelfFaceProps): ReactNode {
	// Constants
	const Face = FACES[look];
	const room = roomFor(look, layout);
	const seen = show.filter((one) => room.includes(one));

	return (
		<span className={`lib-card lib-k-${look}`} style={faceStyle(item)}>
			{layout === "list" ? (
				<RowFace item={item} look={look} show={seen} parts={parts} />
			) : (
				<Face item={item} compact={layout === "compact"} show={seen} badge={badge} />
			)}
		</span>
	);
}
