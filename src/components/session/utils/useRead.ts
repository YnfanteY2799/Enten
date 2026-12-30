import { useReaderStore, type ReadTarget } from "@/stores/readerStore.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { readerOpen } from "@/api/Reader/index.ts";
import { showToast } from "@/stores/undoStore.ts";

/** What stops a chapter from opening, in the app's own words. */
const KNOWN: ReadonlySet<string> = new Set(["file_missing", "file_unsafe", "reader_failed"]);

/**
 * *Read*: opens a chapter of the library in the user's manga program, and asks which one when none is picked or it is gone.
 *
 * ponytail: the reader of Enten itself takes its place (M10). Until then nobody knows how far one got, so nothing is marked as read.
 *
 * @example
 * ```tsx
 * const read = useRead();
 * <button type="button" onClick={(): void => read({ fileId: 5, name: "Berserk Ch. 12" })}>Read</button>
 * ```
 */
export default function useRead(): (target: ReadTarget) => void {
	// Hooks
	const t = useT();

	// Functions
	async function start(target: ReadTarget): Promise<void> {
		try {
			const { name } = await readerOpen(target.fileId);
			showToast({
				key: "reader",
				tone: "done",
				text: name === null ? t("reader.opened.system", { name: target.name }) : t("reader.opened", { name: target.name, program: name }),
			});
		} catch (cause) {
			const code = ipcCode(cause);
			if (code === "reader_not_set" || code === "reader_not_found") useReaderStore.setState({ picking: { target, lost: code === "reader_not_found" } });
			else
				showToast({
					key: "reader",
					tone: "error",
					seconds: 8,
					text: code && KNOWN.has(code) ? t(`reader.error.${code}`) : ipcMessage(cause, t("reader.error.reader_failed")),
				});
		}
	}

	return (target) => void start(target);
}
