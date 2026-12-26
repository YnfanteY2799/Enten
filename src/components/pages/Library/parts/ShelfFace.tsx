import { roomFor } from "../utils/choices.ts";
import MinimalFace from "./faces/MinimalFace.tsx";
import BannerFace from "./faces/BannerFace.tsx";
import PosterFace from "./faces/PosterFace.tsx";
import SpineFace from "./faces/SpineFace.tsx";
import InfoFace from "./faces/InfoFace.tsx";
import BookFace from "./faces/BookFace.tsx";
import RowFace from "./faces/RowFace.tsx";

import type { LibraryCard, LibraryLayout, LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ComponentType, ReactNode } from "react";

/** `show`: what is picked and has room on this card. */
export type FaceProps = { item: LibraryItem; compact: boolean; show: ReadonlyArray<LibraryShow> };

type ShelfFaceProps = { item: LibraryItem; look: LibraryCard; layout: LibraryLayout; show: ReadonlyArray<LibraryShow> };

const FACES: Record<LibraryCard, ComponentType<FaceProps>> = {
	poster: PosterFace,
	spine: SpineFace,
	banner: BannerFace,
	info: InfoFace,
	minimal: MinimalFace,
	book: BookFace,
};

/**
 * What a card looks like (F172, D-79), without what it does: the shelf and the card editor draw the same one.
 *
 * To add a style: its face here, its name in `LibraryCard` and in Rust, its room in `choices.ts`, its grid in `ShelfGrid`, and `library.card.*`
 * in both locales.
 *
 * @example
 * ```tsx
 * <ShelfFace item={item} look="banner" layout="grid" show={["next", "progress"]} />
 * ```
 */
export default function ShelfFace({ item, look, layout, show }: ShelfFaceProps): ReactNode {
	// Constants
	const Face = FACES[look];
	const room = roomFor(look, layout);
	const seen = show.filter((one) => room.includes(one));

	return layout === "list" ? <RowFace item={item} look={look} show={seen} /> : <Face item={item} compact={layout === "compact"} show={seen} />;
}
