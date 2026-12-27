import { libraryJob, libraryJobResume, libraryJobStop, type LibraryJob } from "@/api/Library/index.ts";
import { cn, formatSizeBytes, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useLibraryJobStore } from "@/stores/libraryJobStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { m, AnimatePresence } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import LeftBehind from "./LeftBehind.tsx";

/** Why a job ended that has words of its own. */
const ENDS: ReadonlySet<string> = new Set(["disk_full", "folder_offline"]);

/** Reads the job again. A failed read changes nothing. */
async function ask(): Promise<void> {
	if (!isTauriRuntime()) return;
	const now = await libraryJob().catch(() => undefined);
	if (now !== undefined) useLibraryJobStore.setState({ job: now });
}

const PILL = cn(FOCUS_RING, "h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-50");
const MAIN = cn(PILL, "bg-foreground text-background hover:bg-foreground/85");
const QUIET = cn(PILL, "text-muted-foreground hover:bg-foreground/6 hover:text-foreground");

/**
 * The one long job of the library (D-88), at the corner of the window while the app is used: how far it is, and *Stop*. One that was stopped, that could
 * not go on or that Enten was closed in the middle of offers to go on. What stayed behind is said at the end.
 *
 * Trap: the shell's overlays let the pointer through, so this takes it back.
 * Trap: while Enten is locked nothing is told to the page, so it asks again after.
 *
 * @example
 * ```tsx
 * <LibraryJobNotice />
 * ```
 */
export default function LibraryJobNotice(): ReactNode {
	// State
	const [busy, setBusy] = useState<boolean>(false);
	const [listed, setListed] = useState<LibraryJob | null>(null);

	// Hooks
	const t = useT();
	const job = useLibraryJobStore((state) => state.job);

	useTauriEvent<LibraryJob>("enten:library-job", hear);
	useTauriEvent<{ locked: boolean }>("enten:lock-changed", ({ locked }) => {
		if (!locked) void ask();
	});

	// Functions
	function hear(next: LibraryJob): void {
		setBusy(false);
		const plain = next.state === "done" && next.leftCount === 0;
		useLibraryJobStore.setState({ job: plain ? null : next });
		if (plain) showToast({ key: "library-job", tone: "done", text: t("library.job.done", { count: next.done }) });
	}

	async function run(work: () => Promise<null>): Promise<boolean> {
		setBusy(true);
		try {
			await work();
			return true;
		} catch (cause) {
			setBusy(false);
			showToast({ key: "library-job", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
			void ask();
			return false;
		}
	}

	async function letGo(): Promise<void> {
		if (job?.state !== "done" && !(await run(libraryJobStop))) return;
		setBusy(false);
		useLibraryJobStore.setState({ job: null });
	}

	// Effects
	useEffect(() => {
		void ask();
	}, []);

	function body({ state, mode, done, total, bytes, totalBytes, name, left, leftCount }: LibraryJob): ReactNode {
		const running = state === "running";
		const part = totalBytes > 0 ? Math.min(1, bytes / totalBytes) : 0;
		const why = state === "failed" ? left[left.length - 1] : undefined;
		return (
			<>
				<p className="text-[14px] leading-snug font-semibold text-pretty">
					{running ? t("library.job.move", { mode }) : state === "done" ? t("library.job.done", { count: done }) : t(`library.job.${state}`)}
				</p>
				{running && (
					<>
						<p className="mt-1 text-[12.5px] leading-snug text-muted-foreground tabular-nums">
							{total === 0
								? t("library.job.looking")
								: t("library.job.count", { done, total, size: formatSizeBytes(bytes), whole: formatSizeBytes(totalBytes) })}
						</p>
						<div
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(part * 100)}
							aria-label={t("library.job.move", { mode })}
							className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-foreground/10"
						>
							<m.div
								className="h-full origin-left rounded-full bg-primary"
								initial={false}
								animate={{ scaleX: part }}
								transition={{ duration: 0.5, ease: "linear" }}
							/>
						</div>
						<p title={name ?? undefined} className="mt-2 h-4 truncate text-[12px] leading-4 text-muted-foreground">
							{name}
						</p>
					</>
				)}
				{(state === "stopped" || state === "waiting" || state === "failed") && (
					<p className="mt-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
						{why && `${ENDS.has(why.reason) ? t(`library.job.end.${why.reason}`) : t("library.job.end.other", { why: why.reason })} `}
						{total > 0 && t("library.job.rest", { done, total })}
					</p>
				)}
				{state === "done" && <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t("library.job.left", { count: leftCount })}</p>}
				<div className="mt-3 flex flex-wrap justify-end gap-1.5">
					{running && (
						<button
							type="button"
							data-job-stop
							disabled={busy}
							onClick={(): void => void run(libraryJobStop)}
							className={cn(PILL, "border border-border hover:bg-foreground/5")}
						>
							{t("library.job.stop")}
						</button>
					)}
					{!running && (
						<button type="button" data-job-close disabled={busy} onClick={(): void => void letGo()} className={QUIET}>
							{t(state === "done" ? "library.job.close" : "library.job.leave")}
						</button>
					)}
					{state === "done" && (
						<button type="button" data-job-see onClick={(): void => setListed(job)} className={MAIN}>
							{t("library.job.see")}
						</button>
					)}
					{!running && state !== "done" && (
						<button type="button" data-job-resume disabled={busy} onClick={(): void => void run(libraryJobResume)} className={MAIN}>
							{t("library.job.goOn")}
						</button>
					)}
				</div>
			</>
		);
	}

	return (
		<>
			<AnimatePresence>
				{job && (
					<m.section
						data-library-job={job.state}
						aria-label={t("library.job.label")}
						initial={{ opacity: 0, y: 16 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 12 }}
						transition={{ type: "spring", stiffness: 420, damping: 34 }}
						className="pointer-events-auto fixed right-5 bottom-5 z-40 w-[min(21rem,calc(100vw-2.5rem))] rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-xl"
					>
						{body(job)}
					</m.section>
				)}
			</AnimatePresence>
			{/* Once per change, not twice a second. */}
			<p aria-live="polite" className="sr-only">
				{job &&
					(job.state === "running"
						? t("library.job.move", { mode: job.mode })
						: job.state === "done"
							? t("library.job.left", { count: job.leftCount })
							: t(`library.job.${job.state}`))}
			</p>
			<LeftBehind job={listed} onClose={(): void => setListed(null)} />
		</>
	);
}
