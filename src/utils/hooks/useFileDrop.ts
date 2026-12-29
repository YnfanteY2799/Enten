import { useEffect, useEffectEvent, useId, useSyncExternalStore } from "react";
import { filesInLinks, placesOf } from "@/utils/functions/dropPlaces.ts";
import { dropFile } from "@/api/Desktop/index.ts";

/** What is being dragged over the window, as far as the page can tell before the drop. */
type DragKind = "file" | "text" | null;

type UseFileDropArgs = {
	/** Accepted extensions, lowercase and without the dot. */
	extensions: ReadonlyArray<string>;
	/** Gets a saved copy of the first accepted file, or with `multiple`, of each one in drop order. */
	onDrop?: (path: string) => void;
	/** Gets the first accepted file itself, for a caller that reads it in the page. Nothing is saved, and `onDrop` is not called. */
	onFile?: (file: File) => void;
	/** Take every accepted file of a drop, not only the first. Files of another kind are then reported with `details.skipped`. */
	multiple?: boolean;
	/**
	 * Gets the places of every other file and folder of the drop, so none of them is an error any more. What the webview does not know the place of
	 * is reported with the code `drop_place`.
	 */
	onPlaces?: (paths: ReadonlyArray<string>) => void;
	/** Gets dropped text (a magnet, a link). Leave it out to refuse text. */
	onText?: (text: string) => void;
	/** The drop could not be used: a file of another kind (code `drop_kind`, as `drop_file` also says), or a save that failed. */
	onError?: (cause: unknown) => void;
	/** While false, this target is gone and the one below it (if any) takes drops. */
	enabled?: boolean;
	/** Keeps the target but refuses drops, so nothing below it takes one meanwhile. */
	busy?: boolean;
};

type Target = {
	id: string;
	accepts: (kind: DragKind) => boolean;
	drop: (data: DataTransfer) => void;
};

/**
 * Every enabled target, oldest first. The newest one takes the drop: an open dialog wins over the window-wide one.
 */
let targets: ReadonlyArray<Target> = [];
let kind: DragKind = null;
/** A drag that started in the page (text, an image): it is not ours to take. */
let inside = false;
const listeners = new Set<() => void>();

function emit(): void {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return (): void => {
		listeners.delete(listener);
	};
}

function setKind(next: DragKind): void {
	if (next === kind) return;
	kind = next;
	emit();
}

function kindOf(data: DataTransfer | null): DragKind {
	if (!data || inside) return null;
	const types = Array.from(data.types);
	if (types.includes("Files")) return "file";
	if (types.includes("text/uri-list") || types.includes("text/plain")) return "text";
	return null;
}

function top(): Target | undefined {
	return targets[targets.length - 1];
}

/**
 * Lets the page take drops, and never lets the webview open a dropped file in place of the app.
 * Call once, before the app renders.
 *
 * Why: native drop handling is off (`dragDropEnabled: false`), because with it on, Windows refuses every drop that is
 * not a file, so a magnet could never be dropped.
 *
 * Trap: `dragleave` fires on every child the pointer crosses; only one with no `relatedTarget` means it left the window.
 */
export function installDropGuard(): void {
	window.addEventListener("dragstart", () => {
		inside = true;
	});
	window.addEventListener("dragend", () => {
		inside = false;
	});
	window.addEventListener("dragenter", (event) => {
		setKind(kindOf(event.dataTransfer));
	});
	window.addEventListener("dragover", (event) => {
		if (inside) return;
		event.preventDefault();
		const current = kindOf(event.dataTransfer);
		setKind(current);
		if (event.dataTransfer) event.dataTransfer.dropEffect = top()?.accepts(current) ? "copy" : "none";
	});
	window.addEventListener("dragleave", (event) => {
		if (event.relatedTarget === null) setKind(null);
	});
	window.addEventListener("drop", (event) => {
		if (inside) return;
		event.preventDefault();
		const current = kindOf(event.dataTransfer);
		setKind(null);
		const target = top();
		if (target && event.dataTransfer && target.accepts(current)) target.drop(event.dataTransfer);
	});
}

/** The text of a drop: the first link of a uri-list, else the plain text. */
function droppedText(data: DataTransfer): string {
	const links = data
		.getData("text/uri-list")
		.split(/\r?\n/)
		.filter((line) => line && !line.startsWith("#"));
	return (links[0] ?? data.getData("text/plain")).trim();
}

/**
 * Take a .torrent, a backup or a magnet dropped anywhere on the window.
 *
 * A dropped file is saved to Enten's data first (`drop_file`), so `onDrop` gets a path like a picked file would.
 * Needs `installDropGuard()` to have run.
 *
 * @returns `true` while something this target takes is dragged over the window.
 *
 * @example
 * ```ts
 * const dragging = useFileDrop({ extensions: ["torrent"], onDrop: addTorrentFile, onText: setLink, enabled: open });
 * ```
 */
export default function useFileDrop({
	extensions,
	onDrop,
	onFile,
	multiple = false,
	onPlaces,
	onText,
	onError,
	enabled = true,
	busy = false,
}: UseFileDropArgs): boolean {
	// Hooks
	const id = useId();
	const current = useSyncExternalStore(subscribe, (): DragKind => kind);
	const isTop = useSyncExternalStore(subscribe, (): boolean => top()?.id === id);

	// Constants
	const takesText = onText !== undefined;

	// Memoized Functions
	const accepts = useEffectEvent((next: DragKind): boolean => !busy && (next === "file" || (next === "text" && takesText)));

	const take = useEffectEvent((data: DataTransfer): void => {
		const files = Array.from(data.files);
		// Before anything is waited for: after the drop it is empty.
		const linked = onPlaces ? filesInLinks(data) : [];
		if (files.length === 0 && linked.length === 0) {
			const text = droppedText(data);
			if (text) onText?.(text);
			return;
		}
		const accepted = files.filter(({ name }) => isAccepted(name));
		if (onPlaces && accepted.length < Math.max(files.length, linked.length)) {
			void findPlaces(
				files.filter((one) => !accepted.includes(one)),
				linked.filter((path) => !isAccepted(path)),
			);
			if (accepted.length === 0) return;
		}
		if (accepted.length === 0) {
			onError?.({ code: "drop_kind", message: "" });
			return;
		}
		if (onFile) {
			onFile(accepted[0]);
			return;
		}
		if (!multiple) {
			dropFile(accepted[0]).then(onDrop, (cause: unknown) => onError?.(cause));
			return;
		}
		const skipped = files.length - accepted.length;
		if (skipped > 0 && !onPlaces) onError?.({ code: "drop_kind", message: "", details: { skipped } });
		saveInOrder(accepted);
	});

	// Functions
	function isAccepted(name: string): boolean {
		return extensions.some((extension) => name.toLowerCase().endsWith(`.${extension}`));
	}

	async function findPlaces(files: ReadonlyArray<File>, linked: ReadonlyArray<string>): Promise<void> {
		const paths = linked.length > 0 ? linked : await placesOf(files).catch(() => []);
		if (paths.length > 0) onPlaces?.(paths);
		else onError?.({ code: "drop_place", message: "" });
	}

	/** One at a time, so each path arrives in the order the files were dropped, and the first one is not kept waiting. */
	async function saveInOrder(files: ReadonlyArray<File>): Promise<void> {
		for (const file of files) {
			try {
				onDrop?.(await dropFile(file));
			} catch (cause) {
				onError?.(cause);
			}
		}
	}

	// Effects
	useEffect(() => {
		if (!enabled) return;
		const target: Target = { id, accepts: (next) => accepts(next), drop: (data) => take(data) };
		targets = [...targets, target];
		emit();
		return (): void => {
			targets = targets.filter((one) => one !== target);
			emit();
		};
	}, [enabled, id]);

	return isTop && current !== null && !busy && (current === "file" || (current === "text" && takesText));
}
