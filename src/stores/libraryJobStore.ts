import type { LibraryJob } from "@/api/Library/index.ts";
import { create } from "zustand";

/** The one long job of the library, as it was last heard of. `LibraryJobNotice` keeps it. */
export const useLibraryJobStore = create<{ job: LibraryJob | null }>(() => ({ job: null }));

/**
 * True while a job of the library runs, a move or a rebuild: until it ends no folder can be changed.
 *
 * @example
 * ```ts
 * const moving = useLibraryBusy();
 * ```
 */
export function useLibraryBusy(): boolean {
	return useLibraryJobStore(({ job }) => job?.state === "running");
}
