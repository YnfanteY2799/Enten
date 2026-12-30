import { create } from "zustand";

/** What *Drop to add* is looking at: files and folders of this computer, by their place. Empty while nobody adds anything. */
export const useAddStore = create<{ paths: ReadonlyArray<string> }>(() => ({ paths: [] }));

/** Opens the dialog with these. When it is open already, they join what is there. */
export function addToLibrary(paths: ReadonlyArray<string>): void {
	useAddStore.setState((now) => ({ paths: [...new Set([...now.paths, ...paths])] }));
}

export function closeAdding(): void {
	useAddStore.setState({ paths: [] });
}

/** The page that has use for subtitles right now: the series that is open. */
let subtitleTaker: ((paths: ReadonlyArray<string>) => void) | null = null;

/** From now on dropped subtitles come here. Returns what ends it. */
export function takeSubtitles(taker: (paths: ReadonlyArray<string>) => void): () => void {
	subtitleTaker = taker;
	return (): void => {
		if (subtitleTaker === taker) subtitleTaker = null;
	};
}

/** Whether an open page took them. Else they are like any other file. */
export function offerSubtitles(paths: ReadonlyArray<string>): boolean {
	if (!subtitleTaker || paths.length === 0) return false;
	subtitleTaker(paths);
	return true;
}
