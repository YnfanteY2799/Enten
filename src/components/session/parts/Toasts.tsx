import { closeToast, flushToasts, holdToasts, undoLatest, undoToast, useUndoStore, type Toast } from "@/stores/undoStore.ts";
import { ArrowCounterClockwiseIcon, CheckCircleIcon, InfoIcon, WarningCircleIcon, XIcon } from "@phosphor-icons/react";
import { cn, isTypingTarget } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, AnimatePresence } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** More than this and the oldest wait out of sight; their timers still run. */
const VISIBLE = 3;

const BUTTON = `shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold transition-colors ${FOCUS_RING}`;

function ToneIcon({ tone }: { tone: Toast["tone"] }): ReactNode {
	switch (tone) {
		case "error":
			return <WarningCircleIcon size={20} weight="fill" className="shrink-0 text-destructive" />;
		case "done":
			return <CheckCircleIcon size={20} weight="fill" className="shrink-0 text-primary" />;
		case "busy":
			return <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />;
		case "info":
			return <InfoIcon size={20} weight="fill" className="shrink-0 text-muted-foreground" />;
	}
}

/**
 * The toasts at the bottom of the window: undo for deletes and setting changes (F170), and short notices.
 * The store owns the timers, so a delete still runs after the page that asked for it is gone.
 *
 * Pointing at the stack or focusing it stops every countdown. Ctrl+Z (⌘Z) undoes the newest, outside text fields.
 * Leaving the page runs what is still waiting, so a delete is never lost half-way.
 *
 * They stand over sheets and dialogs (up to `z-231`), which offer an undo too, and under menus (`z-240`). A bar at the foot of a page lifts them
 * with `--toast-lift`.
 *
 * Trap: they are drawn in the body. Inside the window's frame, which is a layer of its own, every sheet covers them whatever their `z` is. An open
 * dialog hides the rest of the body from screen readers, except what has `aria-live`.
 *
 * @example
 * ```tsx
 * <Toasts />
 * ```
 */
export default function Toasts(): ReactNode {
	// Hooks
	const t = useT();
	const toasts = useUndoStore((state) => state.toasts);
	const held = useUndoStore((state) => state.held);

	// Constants
	const shown = toasts.slice(-VISIBLE);

	// Effects
	useEffect(() => {
		function onKey(event: KeyboardEvent): void {
			if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") return;
			if (isTypingTarget(event.target)) return;
			if (undoLatest()) event.preventDefault();
		}
		window.addEventListener("keydown", onKey);
		window.addEventListener("pagehide", flushToasts);
		return (): void => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pagehide", flushToasts);
		};
	}, []);

	return createPortal(
		<section
			aria-live="polite"
			aria-label={t("toast.region")}
			className="pointer-events-none fixed inset-x-0 bottom-[calc(1.25rem+var(--toast-lift,0px))] z-235 flex flex-col items-center gap-2 px-4 transition-[bottom] duration-200"
			onPointerEnter={(): void => holdToasts(true)}
			onPointerLeave={(): void => holdToasts(false)}
			onFocus={(): void => holdToasts(true)}
			onBlur={(event): void => {
				if (!event.currentTarget.contains(event.relatedTarget)) holdToasts(false);
			}}
		>
			<AnimatePresence initial={false}>
				{shown.map((toast) => (
					<m.div
						key={toast.id}
						layout="position"
						role={toast.tone === "error" ? "alert" : "status"}
						data-toast={toast.key}
						initial={{ opacity: 0, y: 12 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
						transition={{ type: "spring", stiffness: 420, damping: 32 }}
						className={cn(
							"pointer-events-auto relative flex max-w-[min(32rem,100%)] items-center gap-3 overflow-hidden border border-border bg-card py-2 ps-3 pe-2 shadow-lg",
							toast.wrap ? "rounded-3xl" : "rounded-full",
						)}
					>
						<ToneIcon tone={toast.tone} />
						<p className={cn("min-w-0 text-[13.5px] text-foreground", toast.wrap ? "leading-snug text-pretty" : "truncate")} title={toast.text}>
							{toast.text}
						</p>
						{toast.undo && (
							<button
								type="button"
								className={cn(BUTTON, "inline-flex items-center gap-1.5 text-primary hover:bg-primary/10")}
								onClick={(): void => undoToast(toast.id)}
							>
								<ArrowCounterClockwiseIcon size={14} weight="bold" />
								{t("toast.undo")}
							</button>
						)}
						{toast.action && (
							<button
								type="button"
								className={cn(BUTTON, "text-primary hover:bg-primary/10")}
								onClick={(): void => {
									toast.action?.run();
									closeToast(toast.id);
								}}
							>
								{toast.action.label}
							</button>
						)}
						{toast.tone !== "busy" && (
							<button
								type="button"
								aria-label={t("toast.close")}
								onClick={(): void => closeToast(toast.id)}
								className={`grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground ${FOCUS_RING}`}
							>
								<XIcon size={14} weight="bold" />
							</button>
						)}
						{toast.undo && toast.seconds !== null && (
							<span
								aria-hidden
								className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary/50"
								style={{ animation: `enten-toast-drain ${toast.seconds}s linear forwards`, animationPlayState: held ? "paused" : "running" }}
							/>
						)}
					</m.div>
				))}
			</AnimatePresence>
		</section>,
		document.body,
	);
}
