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
