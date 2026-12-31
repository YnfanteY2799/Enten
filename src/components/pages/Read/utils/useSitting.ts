import { readerAt, readerSet, readerStart, readerStop, type ReaderLook, type ReaderSession } from "@/api/Reader/index.ts";
import { LIBRARY_KEY, fileDetailsOptions } from "@/api/Library/index.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { onRead, useReaderStore } from "@/stores/readerStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useIsPresent } from "motion/react";

/** A page has to be on the screen this long before it is written down. */
const SAVE_MS = 500;

/** `code`: of Rust, or `null` when there is none. */
export type SittingProblem = { code: string | null; cause: unknown };

export type Sitting = {
	/** `null`: it still opens, or it did not. */
	session: ReaderSession | null;
	look: ReaderLook;
	problem: SittingProblem | null;
	/** Opens it again, at the page that was written last. */
	again: () => void;
	/** The last page that is on the screen. */
	saw: (page: number) => void;
	setLook: (change: Partial<ReaderLook>) => void;
	/** A page did not come. When the file is gone, that is the problem of all of them. */
	check: () => void;
};

const GONE: SittingProblem = { code: "file_missing", cause: { code: "file_missing" } };
const NO_LOOK: ReaderLook = { mode: null, direction: null, firstAlone: null };

/**
 * Opens a chapter or a volume in Enten's reader, writes how far it is, and closes it when the page is left.
 *
 * Trap: StrictMode mounts twice, and the next chapter comes in as this one goes. So starting waits for the next task, and closing only happens
 * when the address is not the reader's any more: `reader_start` closes what was open before.
 *
 * @example
 * ```ts
 * const { session, saw } = useSitting(12);
 * ```
 */
export default function useSitting(fileId: number): Sitting {
	// Refs
	/** The session that is open, for what runs after the page is gone. */
	const open = useRef<string | null>(null);
	const waiting = useRef<{ page: number; timer: number } | null>(null);
	const checking = useRef<boolean>(false);

	// State
	const [session, setSession] = useState<ReaderSession | null>(null);
	const [problem, setProblem] = useState<SittingProblem | null>(null);
	const [look, setOwnLook] = useState<ReaderLook>(NO_LOOK);
	const [tries, setTries] = useState<number>(0);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const present = useIsPresent();
	const locked = useSessionStore((state) => state.locked);

	// Functions
	function take(next: ReaderSession): void {
		open.current = next.session;
		setOwnLook(next.look);
		setSession(next);
	}

	/** Writes the page that waits. */
	async function settle(): Promise<void> {
		const now = waiting.current;
		waiting.current = null;
		if (now === null || open.current === null) return;
		window.clearTimeout(now.timer);
		try {
			await readerAt(open.current, now.page);
		} catch (cause) {
			// Another window of Enten, or another chapter, took its place.
			if (ipcCode(cause) === "reader_closed") setTries((count) => count + 1);
			else showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function close(): Promise<void> {
		const closing = open.current;
		if (closing === null) return;
		await settle();
		open.current = null;
		await readerStop(closing).catch(() => undefined);
		// In full screen the sidebar was away, and it is what keeps the library fresh.
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, "manga"] });
	}

	async function check(): Promise<void> {
		if (checking.current) return;
		checking.current = true;
		try {
			const { pages } = await client.fetchQuery({ ...fileDetailsOptions("manga", fileId), staleTime: 0 });
			// It was a book when it was opened. The library only notices a while later.
			if (!pages) setProblem(GONE);
		} catch (cause) {
			if (ipcCode(cause) === "file_missing" || ipcCode(cause) === "not_found") setProblem({ code: "file_missing", cause });
		} finally {
			checking.current = false;
		}
	}

	async function setLook(change: Partial<ReaderLook>): Promise<void> {
		const before = look;
		setOwnLook({ ...look, ...change });
		// One without a series is only remembered as long as it is open.
		if (!session?.series) return;
		try {
			setOwnLook(await readerSet(session.series.id, change));
		} catch (cause) {
			setOwnLook(before);
			showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	// Memoized Functions
	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		setProblem(null);
		setSession(null);
		const { ready } = useReaderStore.getState();
		useReaderStore.setState({ ready: null });
		if (ready?.file.id === fileId) {
			take(ready);
			return;
		}
		if (!isTauriRuntime()) return;
		try {
			const next = await readerStart(fileId);
			if (!isStale()) take(next);
			// Left before it came.
			else if (!onRead()) void readerStop(next.session).catch(() => undefined);
		} catch (cause) {
			if (isStale()) return;
			setSession(null);
			setProblem({ code: ipcCode(cause), cause });
		}
	});
	const settleNow = useEffectEvent(settle);
	const closeNow = useEffectEvent(close);

	// Effects
	useEffect(() => {
		let stale = false;
		// Asked again by hand is another start.
		void tries;
		const timer = window.setTimeout(() => void begin(() => stale), 0);
		return (): void => {
			stale = true;
			window.clearTimeout(timer);
		};
	}, [tries]);

	useEffect(() => {
		const mine = (): Promise<void> => settleNow();
		useReaderStore.setState({ settle: mine });
		return (): void => {
			if (useReaderStore.getState().settle === mine) useReaderStore.setState({ settle: null });
		};
	}, []);

	useEffect(() => {
		if (locked) void settleNow();
	}, [locked]);

	// The page is still going out: what comes in then knows already how far it got.
	useEffect(() => {
		if (!present) void closeNow();
	}, [present]);

	useEffect(() => {
		return (): void => {
			if (!onRead()) void closeNow();
		};
	}, []);

	return {
		session,
		look,
		problem,
		again: () => setTries((count) => count + 1),
		saw: (page) => {
			if (waiting.current !== null) window.clearTimeout(waiting.current.timer);
			waiting.current = { page, timer: window.setTimeout(() => void settle(), SAVE_MS) };
		},
		setLook: (change) => void setLook(change),
		check: () => void check(),
	};
}
