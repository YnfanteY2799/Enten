import type { LibraryCard, LibraryLayout, LibrarySize } from "@/stores/settingsStore.ts";

/** `--g` is the gap, which the planks reach across; `--k` is how large the drawing is. */
const COVERS: Record<LibrarySize, string> = {
	small: "grid gap-x-(--g) gap-y-7 [--g:18px] grid-cols-[repeat(auto-fill,minmax(min(7.75rem,30%),1fr))]",
	medium: "grid gap-x-(--g) gap-y-8.5 [--g:26px] grid-cols-[repeat(auto-fill,minmax(min(10.5rem,30%),1fr))]",
	large: "grid gap-x-(--g) gap-y-10 [--g:32px] grid-cols-[repeat(auto-fill,minmax(min(14.5rem,44%),1fr))]",
};

/** Columns by what a card needs, so a wide window gets more of them and not larger ones. */
const GRID: Record<LibraryCard, Record<LibrarySize, string>> = {
	poster: COVERS,
	obi: COVERS,
	upright: COVERS,
	print: COVERS,
	depth: COVERS,
	foil: COVERS,
	waterline: COVERS,
	book: {
		small: "grid gap-x-6 gap-y-9 grid-cols-[repeat(auto-fill,minmax(min(9rem,30%),1fr))]",
		medium: "grid gap-x-7.5 gap-y-11 grid-cols-[repeat(auto-fill,minmax(min(12rem,30%),1fr))]",
		large: "grid gap-x-9 gap-y-12 grid-cols-[repeat(auto-fill,minmax(min(16rem,44%),1fr))]",
	},
	spine: {
		small: "flex flex-wrap items-end gap-x-[3px] gap-y-7 [--k:0.78]",
		medium: "flex flex-wrap items-end gap-x-[3px] gap-y-8.5 [--k:1]",
		large: "flex flex-wrap items-end gap-x-[3px] gap-y-10 [--k:1.3]",
	},
	ticket: {
		small: "grid gap-6 [--k:0.88] grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]",
		medium: "grid gap-x-6.5 gap-y-8 [--k:1] grid-cols-[repeat(auto-fill,minmax(min(25rem,100%),1fr))]",
		large: "grid gap-8 [--k:1.3] grid-cols-[repeat(auto-fill,minmax(min(33rem,100%),1fr))]",
	},
	catalogue: {
		small: "grid items-start gap-x-5 gap-y-7 [--clip:78px] grid-cols-[repeat(auto-fill,minmax(min(18rem,100%),1fr))]",
		medium: "grid items-start gap-x-6.5 gap-y-8.5 grid-cols-[repeat(auto-fill,minmax(min(21rem,100%),1fr))]",
		large: "grid items-start gap-x-8 gap-y-10 [--clip:116px] grid-cols-[repeat(auto-fill,minmax(min(27rem,100%),1fr))]",
	},
};

const COVERS_SMALL = "grid gap-x-(--g) gap-y-5 [--g:12px] grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]";
const COMPACT: Partial<Record<LibraryCard, string>> = {
	spine: "flex flex-wrap items-end gap-x-[3px] gap-y-6 [--k:0.62]",
	ticket: "grid gap-4 [--k:0.66] grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]",
	catalogue: "grid items-start gap-x-4 gap-y-5 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]",
	book: "grid gap-x-4 gap-y-6 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]",
};

/** How the cards of a style stand beside each other. */
export function gridClass(look: LibraryCard, layout: LibraryLayout, size: LibrarySize): string {
	if (layout === "list") return "border-y border-border";
	return layout === "compact" ? (COMPACT[look] ?? COVERS_SMALL) : GRID[look][size];
}
