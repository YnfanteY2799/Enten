import { readerAt, readerPlace, readerSet, readerStart, readerStop } from "@/api/Reader/index.ts";
import { LIBRARY_KEY, fileDetailsOptions } from "@/api/Library/index.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { onRead, useReaderStore } from "@/stores/readerStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useIsPresent } from "motion/react";

import type { NovelSpot, ReaderArriving, ReaderEvent, ReaderLook, ReaderSession, ReaderTarget, ReaderWaits } from "@/api/Reader/index.ts";

/** A page has to be on the screen this long before it is written down. */
const SAVE_MS = 500;
const LOOK_MS = 250;

/** `code`: of Rust, or `null` when there is none. */
export type SittingProblem = { code: string | null; cause: unknown };

export type Sitting = {
	/** `null`: it still opens, or it did not. */
	session: ReaderSession | null;
	/** What a download still needs before it opens. */
	waits: ReaderWaits | null;
	/** How far the download is that is read. `null`: it is a file of the Library. */
	arriving: ReaderArriving | null;
	look: ReaderLook;
	problem: SittingProblem | null;
	/** Opens it again, at the page that was written last. */
	again: () => void;
	/** The last page that is on the screen. */
	saw: (page: number) => void;
	/** The paragraph at the top of the screen, in a light novel. `seen`: the end of the last chapter is on it. */
	sawPlace: (place: NovelSpot, seen: boolean) => void;
	setLook: (change: Partial<ReaderLook>) => void;
	/** A page did not come. When the file is gone, that is the problem of all of them. */
	check: () => void;
};

const GONE: SittingProblem = { code: "file_missing", cause: { code: "file_missing" } };
const NO_LOOK: ReaderLook = { mode: null, direction: null, firstAlone: null, group: null, scrollSpeed: null, turnSeconds: null };

/**
 * Opens a chapter or a volume in Enten's reader, writes how far it is, and closes it when the page is left. One of a download is waited for, and
 * goes on under the same pages once it is a file of the Library (F120).
 *
 * Trap: StrictMode mounts twice, and the next chapter comes in as this one goes. So starting waits for the next task, and closing only happens
 * when the address is not the reader's any more: `reader_start` closes what was open before.
 *
 * @example
 * ```ts
 * const { session, saw } = useSitting({ fileId: 12, exact: true });
 * ```
 */
export default function useSitting(target: ReaderTarget): Sitting {
	// Refs
	/** The session that is open, for what runs after the page is gone. */
	const open = useRef<string | null>(null);
	const waiting = useRef<{ write: (session: string) => Promise<unknown>; timer: number } | null>(null);
	const checking = useRef<boolean>(false);
	/** Rust waits for a download. */
	const starting = useRef<boolean>(false);
	/** What was picked and is not written yet: a slider says every step. */
	const picks = useRef<{ change: Partial<ReaderLook>; timer: number } | null>(null);

	// State
	const [session, setSession] = useState<ReaderSession | null>(null);
	const [waits, setWaits] = useState<ReaderWaits | null>(null);
	const [arriving, setArriving] = useState<ReaderArriving | null>(null);
	const [problem, setProblem] = useState<SittingProblem | null>(null);
	const [look, setOwnLook] = useState<ReaderLook>(NO_LOOK);
	const [tries, setTries] = useState<number>(0);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const present = useIsPresent();
	const locked = useSessionStore((state) => state.locked);

	// Constants
	const fileId = session?.file.id ?? ("fileId" in target ? target.fileId : null);

	// Functions
	function take(next: ReaderSession): void {
		open.current = next.session;
		setWaits(null);
		setOwnLook(next.look);
		setArriving(next.arriving);
		setSession(next);
	}

	/** The last place counts. It is written once it was on the screen for a while. */
	function later(write: (session: string) => Promise<unknown>): void {
		if (waiting.current !== null) window.clearTimeout(waiting.current.timer);
		waiting.current = { write, timer: window.setTimeout(() => void settle(), SAVE_MS) };
	}

	/** Writes the place that waits. */
	async function settle(): Promise<void> {
		const now = waiting.current;
		waiting.current = null;
		if (now === null || open.current === null) return;
		window.clearTimeout(now.timer);
		try {
			await now.write(open.current);
		} catch (cause) {
			// Another window of Enten, or another chapter, took its place.
			if (ipcCode(cause) === "reader_closed") setTries((count) => count + 1);
			else showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function close(): Promise<void> {
		const closing = open.current;
		if (closing === null) {
			// Nobody waits for that download any more.
			if (starting.current) void readerStop(null).catch(() => undefined);
			starting.current = false;
			return;
		}
		await settle();
		open.current = null;
		await readerStop(closing).catch(() => undefined);
		// In full screen the sidebar was away, and it is what keeps the library fresh.
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, "manga"] });
	}

	async function check(): Promise<void> {
		if (checking.current || fileId === null) return;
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

	/** What was picked and nobody wrote. */
	function takePicks(): Partial<ReaderLook> | undefined {
		const change = picks.current?.change;
		picks.current = null;
		return change;
	}

	async function keepLook(series: number): Promise<void> {
		const change = takePicks();
		if (!change) return;
		try {
			const kept = await readerSet(series, change);
			// What was picked since is newer, and is still written.
			setOwnLook((prev) => (picks.current === null ? kept : prev));
		} catch (cause) {
			setTries((count) => count + 1);
			showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	function setLook(change: Partial<ReaderLook>): void {
		setOwnLook((prev) => ({ ...prev, ...change }));
		// One without a series is only remembered as long as it is open.
		const series = session?.series?.id;
		if (series === undefined) return;
		if (picks.current) window.clearTimeout(picks.current.timer);
		// It is written although the page is left meanwhile.
		picks.current = { change: { ...picks.current?.change, ...change }, timer: window.setTimeout(() => void keepLook(series), LOOK_MS) };
	}

	// Memoized Functions
	const begin = useEffectEvent(async (isStale: () => boolean): Promise<void> => {
		setProblem(null);
		setSession(null);
		setWaits(null);
		open.current = null;
		const { ready } = useReaderStore.getState();
		useReaderStore.setState({ ready: null });
		if (ready && "fileId" in target && ready.file.id === target.fileId) {
			take(ready);
			return;
		}
		if (!isTauriRuntime()) return;
		starting.current = "torrentId" in target;
		try {
			const next = await readerStart(target);
			if (!isStale()) take(next);
			// Left before it came.
			else if (!onRead()) void readerStop(next.session).catch(() => undefined);
		} catch (cause) {
			if (isStale()) return;
			setSession(null);
			setProblem({ code: ipcCode(cause), cause });
		}
		if (!isStale()) starting.current = false;
	});
	/** What came while Enten was locked was not told. */
	const unlock = useEffectEvent((): void => {
		if (arriving !== null || problem?.code === "cancelled") setTries((count) => count + 1);
	});
	const settleNow = useEffectEvent(settle);
	const closeNow = useEffectEvent(close);

	// Dependant Hooks
	useTauriEvent<ReaderEvent>("enten:read", (event) => {
		if ("waits" in event) {
			if (session === null) setWaits(event);
			return;
		}
		if (event.session !== open.current) return;
		if ("arriving" in event) setArriving(event.arriving);
		else if ("filed" in event) {
			// The pages on the screen do not change the way they are shown.
			take({ ...event.filed, found: session?.found ?? event.filed.found });
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, "manga"] });
		} else {
			open.current = null;
			setArriving(null);
			setProblem({ code: event.failed, cause: { code: event.failed } });
		}
	});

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
		else unlock();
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
		waits,
		arriving,
		look,
		problem,
		again: () => setTries((count) => count + 1),
		saw: (page) => later((session) => readerAt(session, page)),
		sawPlace: (place, seen) => later((session) => readerPlace(session, place, seen)),
		setLook,
		check: () => void check(),
	};
}
