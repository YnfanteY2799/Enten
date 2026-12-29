import { listen } from "@tauri-apps/api/event";

/** What the webview of Windows has more than others: it can hand the files of a drop to Enten, which knows their places. */
type HostView = { postMessageWithAdditionalObjects?: (message: string, objects: ReadonlyArray<File>) => void };
type Places = { id: number; paths: ReadonlyArray<string | null> };

/** Enten answers at once. Without an answer nobody should wait for ever. */
const ANSWER_MS = 5000;
let asked = 0;

/** The places in a list of links, as Linux gives them. Read it while the drop is going on: later it is empty. */
export function filesInLinks(data: DataTransfer): Array<string> {
	return data
		.getData("text/uri-list")
		.split(/\r?\n/)
		.filter((line) => /^file:\/\//i.test(line))
		.flatMap((line) => {
			try {
				return [decodeURIComponent(new URL(line).pathname)];
			} catch {
				return [];
			}
		});
}

/**
 * Where dropped files and folders are on this computer. The page itself only gets what is in them, which is no way to add 2 GB.
 *
 * Empty when the webview does not say it: on macOS, and for a picture dragged out of a browser.
 * Trap: `src-tauri/src/drop_paths.rs` only hears a text, so the number that tells the answers apart is in it. Tauri listens there too and
 * writes "JSON error" to the console for each drop: that is this message, and nothing is wrong.
 *
 * @example
 * ```ts
 * const paths = await placesOf(Array.from(event.dataTransfer.files));
 * ```
 */
export async function placesOf(files: ReadonlyArray<File>): Promise<Array<string>> {
	const view = (window as { chrome?: { webview?: HostView } }).chrome?.webview;
	if (!view?.postMessageWithAdditionalObjects || files.length === 0) return [];
	asked += 1;
	const id = asked;
	let answer: (paths: Places["paths"]) => void = () => undefined;
	const answered = new Promise<Places["paths"]>((resolve) => {
		answer = resolve;
	});
	const stop = await listen<Places>("enten:drop-paths", ({ payload }) => {
		if (payload.id === id) answer(payload.paths);
	});
	const late = window.setTimeout(() => answer([]), ANSWER_MS);
	try {
		view.postMessageWithAdditionalObjects(`enten-drop:${id}`, files);
		return (await answered).filter((path) => path !== null);
	} catch {
		// One of them is not from the disk.
		return [];
	} finally {
		window.clearTimeout(late);
		stop();
	}
}
