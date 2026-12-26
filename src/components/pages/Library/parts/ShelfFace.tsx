import BookFace from "./faces/BookFace.tsx";
import Rc18Face from "./faces/Rc18Face.tsx";
import MinimalFace from "./faces/MinimalFace.tsx";
import BannerFace from "./faces/BannerFace.tsx";
import PosterFace from "./faces/PosterFace.tsx";
import SpineFace from "./faces/SpineFace.tsx";
import InfoFace from "./faces/InfoFace.tsx";
import RowFace from "./faces/RowFace.tsx";

import type { LibraryCard, LibraryLayout } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ComponentType, ReactNode } from "react";

/** The card styles, and the one card each of the older two designs has. */
export type ShelfLook = LibraryCard | "rc18" | "book";
export type FaceProps = { item: LibraryItem; compact: boolean };

const FACES: Record<ShelfLook, ComponentType<FaceProps>> = {
	poster: PosterFace,
	spine: SpineFace,
	banner: BannerFace,
	info: InfoFace,
	minimal: MinimalFace,
	rc18: Rc18Face,
	book: BookFace,
};

/**
 * What a card looks like (F172), without what it does: the shelf and the card gallery draw the same one.
 *
 * To add a style: its face here, its name in `LibraryCard` and in Rust, its grid in `ShelfGrid`, and `library.card.*` in both locales.
 *
 * @example
 * ```tsx
 * <ShelfFace item={item} look="banner" layout="grid" />
 * ```
 */
export default function ShelfFace({ item, look, layout }: { item: LibraryItem; look: ShelfLook; layout: LibraryLayout }): ReactNode {
	// Constants
	const Face = FACES[look];

	return layout === "list" ? <RowFace item={item} look={look} /> : <Face item={item} compact={layout === "compact"} />;
}
