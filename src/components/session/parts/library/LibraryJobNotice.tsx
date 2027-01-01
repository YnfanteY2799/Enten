import { libraryJob, libraryJobResume, libraryJobStop, type LibraryJob } from "@/api/Library/index.ts";
import { cn, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { jobDetail, jobPart, jobTitle } from "./jobWords.ts";
import { useLibraryJobStore } from "@/stores/libraryJobStore.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { m, AnimatePresence } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import LeftBehind from "./LeftBehind.tsx";
import undoTidy from "./undoTidy.ts";

/** Reads the job again. A failed read changes nothing. */
async function ask(): Promise<void> {
	if (!isTauriRuntime()) return;
	const now = await libraryJob().catch(() => undefined);
	if (now !== undefined) useLibraryJobStore.setState({ job: now });
}

const LABELS = { move: "library.job.label", tidy: "library.tidy.label", rebuild: "library.rebuild.label", add: "library.adding.label" } as const;
const PILL = cn(FOCUS_RING, "h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:opacity-50");
const MAIN = cn(PILL, "bg-foreground text-background hover:bg-foreground/85");
const QUIET = cn(PILL, "text-muted-foreground hover:bg-foreground/6 hover:text-foreground");

/**
 * The one long job of the library (D-88), at the corner of the window while the app is used: how far it is, and *Stop*. One that was stopped, that could
 * not go on or that Enten was closed in the middle of offers to go on. What stayed behind, or what a rebuild changed, is said at the end. New names have an *Undo* there.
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
	const { t, intl } = useIntl();
	const job = useLibraryJobStore((state) => state.job);

	useTauriEvent<LibraryJob>("enten:library-job", hear);
	useTauriEvent<{ locked: boolean }>("enten:lock-changed", ({ locked }) => {
		if (!locked) void ask();
	});

	// Functions
	function hear(next: LibraryJob): void {
		setBusy(false);
		// A rebuild that was stopped changed nothing, so there is nothing to go on with.
		const plain = (next.state === "done" && next.leftCount === 0) || (next.state === "stopped" && next.kind === "rebuild");
		useLibraryJobStore.setState({ job: plain ? null : next });
		if (!plain) return;
		const undo = next.kind === "tidy" && next.done > 0 ? (): void => void undoTidy(t) : undefined;
		showToast({ key: "library-job", tone: "done", text: jobTitle(next, { t, intl }), undo });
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

	async function putBack(): Promise<void> {
		setBusy(true);
		try {
			await undoTidy(t);
		} finally {
			setBusy(false);
		}
		// One that was stopped is let go by it. After a no, it is still there.
		useLibraryJobStore.setState({ job: null });
		void ask();
	}

	// Effects
	useEffect(() => {
		void ask();
	}, []);

	function body(shown: LibraryJob): ReactNode {
		const { state, name } = shown;
		const running = state === "running";
		const part = jobPart(shown);
		const title = jobTitle(shown, { t, intl });
		const detail = jobDetail(shown, { t, intl });
		return (
			<>
				<p className="text-[14px] leading-snug font-semibold text-pretty">{title}</p>
				{running && (
					<>
						<p className="mt-1 text-[12.5px] leading-snug text-muted-foreground tabular-nums">{detail}</p>
						<div
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={Math.round(part * 100)}
							aria-label={title}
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
				{!running && detail && <p className="mt-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">{detail}</p>}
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
					{!running && shown.kind === "tidy" && shown.done > 0 && (
						<button type="button" data-job-undo disabled={busy} onClick={(): void => void putBack()} className={QUIET}>
							{t("library.tidy.undo")}
						</button>
					)}
					{state === "done" && (
						<button type="button" data-job-see onClick={(): void => setListed(job)} className={MAIN}>
							{t(shown.kind === "rebuild" ? "library.rebuild.see" : "library.job.see")}
						</button>
					)}
					{!running && state !== "done" && (
						<button type="button" data-job-resume disabled={busy} onClick={(): void => void run(libraryJobResume)} className={MAIN}>
							{t(shown.kind === "rebuild" ? "library.rebuild.again" : "library.job.goOn")}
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
						aria-label={t(LABELS[job.kind])}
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
				{job && (job.state === "done" ? `${jobTitle(job, { t, intl })}. ${jobDetail(job, { t, intl })}` : jobTitle(job, { t, intl }))}
			</p>
			<LeftBehind job={listed} onClose={(): void => setListed(null)} />
		</>
	);
}
