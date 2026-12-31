import type { ReactNode, Ref } from "react";
import type { ReaderPage } from "@/api/Reader/index.ts";
import type { Size } from "./spreads.ts";

/** What the keys and the bars do with the pages on the screen. */
export type View = {
	/** Moves on inside of what is on the screen. False: there is no more of it that way. */
	scroll: (forward: boolean) => boolean;
	/** A little up or down. */
	nudge: (down: boolean) => void;
	/** Goes to a page. `null`: to what comes after the last one. Only for a strip. */
	goTo: (page: number | null) => void;
	/** Moves a strip on by this many points, or parts of one. False: it is at its end. */
	glide: (by: number) => boolean;
};

/** What is pressed is a button of its own, and not the page. */
export function isControl(target: EventTarget): boolean {
	return target instanceof Element && target.closest("button, a, [data-read-end]") !== null;
}

/** What both ways to read are given. */
export type ViewProps = {
	ref: Ref<View>;
	address: string;
	pages: ReadonlyArray<ReaderPage>;
	/** The room for the pages. */
	stage: Size;
	/** What comes after the last page. */
	end: ReactNode;
	/** Shows or hides the bars. */
	onMiddle: () => void;
	onTrouble: () => void;
	/** The pages still arrive (F120). */
	coming: boolean;
	/** A page is here, and this large. */
	onReady: (page: number, size: Size) => void;
};
