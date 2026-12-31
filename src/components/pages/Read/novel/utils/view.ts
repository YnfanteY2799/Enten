import type { NovelBlock, NovelBook, NovelSpot } from "@/api/Reader/index.ts";
import type { NovelGoal, NovelPlace } from "./places.ts";
import type { NovelTexts } from "./useTexts.ts";
import type { Size } from "../../utils/spreads.ts";
import type { NovelLook } from "./look.ts";
import type { Ref } from "react";

/** What the keys and the bars do with the text on the screen. */
export type NovelViewRef = {
	/** A screen or a page on. False: there is no more that way. */
	scroll: (forward: boolean) => boolean;
	/** A little up or down. */
	nudge: (down: boolean) => void;
	goTo: (goal: NovelGoal) => void;
	/** Moves it on by this many points, or parts of one. False: it is at its end. */
	glide: (by: number) => boolean;
};

/** What is pressed in the text. */
export type NovelPress = {
	onLink: (to: NovelSpot) => void;
	onNote: (note: NovelSpot & { count: number }, from: HTMLElement) => void;
	onPicture: (picture: Extract<NovelBlock, { kind: "picture" }>) => void;
};

/** What both ways to read a novel are given. */
export type NovelViewProps = NovelPress & {
	ref: Ref<NovelViewRef>;
	book: NovelBook;
	address: string;
	texts: NovelTexts;
	look: NovelLook;
	/** The room for the text. */
	stage: Size;
	/** Where it begins. After that it goes by itself, and `goTo` moves it. */
	begin: NovelSpot;
	/** Where the bookmarks are, by `spotKey`. */
	marks: ReadonlySet<string>;
	/** `moved`: someone went there. */
	onPlace: (place: NovelPlace, moved: boolean) => void;
	/** Shows or hides the bars. */
	onMiddle: () => void;
};

/** Someone marks words with the mouse. That is no click on the page. */
export function isSelecting(): boolean {
	return window.getSelection()?.isCollapsed === false;
}
