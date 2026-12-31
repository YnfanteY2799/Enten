import { onRead, useReaderStore, type ReadTarget } from "@/stores/readerStore.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { readerOpen, readerStart } from "@/api/Reader/index.ts";
import { currentSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

/** What stops a chapter from opening, in the app's own words. */
const KNOWN: ReadonlySet<string> = new Set([
	"not_found",
	"file_missing",
	"file_unsafe",
	"reader_failed",
	"reader_password",
	"reader_empty",
	"reader_broken",
	"reader_loose",
	"reader_protected",
	"reader_text",
	"reader_not_yet",
	"stream_off",
	"file_threat",
	"scan_missing",
	"download_gone",
	"download_failed",
]);

/** The error in the app's own words, or in those it came with. */
export function readProblem(cause: unknown, t: ReturnType<typeof useT>): string {
	const code = ipcCode(cause);
	return code && KNOWN.has(code) ? t(`reader.error.${code}`) : ipcMessage(cause, t("reader.error.reader_broken"));
}

/**
 * *Read*: opens a chapter of the library in Enten's own reader, or in the user's manga program when that is what they set (`reader.builtin`).
 *
 * What Enten cannot read itself, such as a PDF, opens in that program too, and it is asked for when none is picked. With `outside` it always does.
 * Such a program does not say how far one got, so nothing is marked as read there.
 *
 * @example
 * ```tsx
 * const read = useRead();
 * <button type="button" onClick={(): void => read({ fileId: 5, name: "Berserk Ch. 12" })}>Read</button>
 * ```
 */
export default function useRead(): (target: ReadTarget, outside?: boolean) => void {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	// Functions
	function failed(cause: unknown): void {
		showToast({ key: "reader", tone: "error", seconds: 8, text: readProblem(cause, t) });
	}

	/** Answers false when it is no book for Enten. */
	async function here({ fileId, exact = false }: ReadTarget): Promise<boolean> {
		try {
			// How far the one before it is, while it is still open.
			await useReaderStore.getState().settle?.();
			const ready = await readerStart({ fileId, exact });
			useReaderStore.setState({ ready });
			// It can be another copy of the same chapter. Back leads to where reading began, not through every chapter.
			void navigate(`/Read/${String(ready.file.id ?? fileId)}`, { replace: onRead() });
		} catch (cause) {
			if (ipcCode(cause) === "reader_kind") return false;
			failed(cause);
		}
		return true;
	}

	async function elsewhere(target: ReadTarget): Promise<void> {
		try {
			const { name } = await readerOpen(target.fileId);
			showToast({
				key: "reader",
				tone: "done",
				text: name === null ? t("reader.opened.system", { name: target.name }) : t("reader.opened", { name: target.name, program: name }),
			});
		} catch (cause) {
			const code = ipcCode(cause);
			// No program opens a folder of pictures as one book.
			if (code === "reader_loose") await here(target);
			else if (code === "reader_not_set" || code === "reader_not_found") useReaderStore.setState({ picking: { target, lost: code === "reader_not_found" } });
			else failed(cause);
		}
	}

	async function start(target: ReadTarget, outside: boolean): Promise<void> {
		if (!outside && currentSlice("reader").builtin && (await here(target))) return;
		await elsewhere(target);
	}

	return (target, outside = false) => void start(target, outside);
}
