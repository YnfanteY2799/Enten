import { cn, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useLibraryJobStore } from "@/stores/libraryJobStore.ts";
import { useRef, useState, type ReactNode } from "react";
import { libraryRebuild } from "@/api/Library/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { AnimatePresence, m } from "motion/react";
import { useMutation } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/types/common.ts";

const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-45");
const GROW = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 } } as const;

/**
 * *Rebuild library* (D-88): reads every file of a mode again as if it were new. It says first what stays, then `LibraryJobNotice` says how far it is.
 *
 * @example
 * ```tsx
 * <RebuildRow key={mode} mode={mode} />
 * ```
 */
export default function RebuildRow({ mode }: { mode: Mode }): ReactNode {
	// Refs
	const askRef = useRef<HTMLButtonElement>(null);

	// State
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const job = useLibraryJobStore((state) => state.job);
	// It answers when the rebuild has started. `enten:library-changed` refreshes the library when it ends (`useSidebarData`).
	const { mutate, reset, error, isPending } = useMutation({ mutationFn: libraryRebuild, onSuccess: () => close() });

	// Constants
	const running = job?.state === "running";
	const rebuilding = running && job.kind === "rebuild";
	const problem = error && (ipcCode(error) === "job_running" ? t("settings.rebuild.job_running") : ipcMessage(error, t("undo.failed")));

	// Functions
	function open(): void {
		reset();
		setAsking(true);
	}

	/** The question had the focus, and it is gone. */
	function close(): void {
		setAsking(false);
		window.setTimeout(() => askRef.current?.focus(), 0);
	}

	return (
		<div data-rebuild className="border-b border-border/50 py-3.5 last:border-b-0">
			<div className="flex items-center justify-between gap-6">
				<div className="min-w-0">
					<h4 className="text-[13.5px] font-medium">{t("settings.rebuild.title", { mode })}</h4>
					<p className="mt-0.5 max-w-[62ch] text-[12px] leading-snug text-pretty text-muted-foreground">{t("settings.rebuild.hint")}</p>
				</div>
				<button
					type="button"
					ref={askRef}
					data-rebuild-ask
					aria-expanded={asking}
					// Still there for the focus that comes back to it.
					aria-disabled={running}
					onClick={(): void => {
						if (!running) (asking ? close : open)();
					}}
					className={cn(PILL, "shrink-0 border border-border hover:bg-foreground/5 aria-disabled:pointer-events-none aria-disabled:opacity-45")}
				>
					{t(rebuilding ? "settings.rebuild.running" : "settings.rebuild.ask")}
				</button>
			</div>
			<AnimatePresence initial={false}>
				{asking && (
					<m.div
						{...GROW}
						role="group"
						aria-label={t("settings.rebuild.question", { mode })}
						className="overflow-clip [overflow-clip-margin:4px]"
						transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
						onKeyDown={(event): void => {
							if (event.key === "Escape") close();
						}}
					>
						<p className="pt-4 text-[13.5px] leading-snug font-semibold">{t("settings.rebuild.question", { mode })}</p>
						<ul className="mt-1.5 max-w-[66ch] list-disc space-y-1 pl-4.5 text-[12.5px] leading-relaxed text-pretty text-muted-foreground marker:text-border">
							<li>{t("settings.rebuild.stays")}</li>
							<li>{t("settings.rebuild.changes", { mode })}</li>
							<li>{t("settings.rebuild.whole")}</li>
						</ul>
						<div className="mt-3 flex flex-wrap gap-2 pb-0.5">
							<button
								type="button"
								data-rebuild-now
								disabled={isPending || running}
								onClick={(): void => mutate(mode)}
								className={cn(PILL, "bg-foreground text-background hover:bg-foreground/85")}
							>
								{t("settings.rebuild.now")}
							</button>
							<button type="button" onClick={close} disabled={isPending} className={cn(PILL, "border border-border hover:bg-foreground/5")}>
								{t("settings.rebuild.no")}
							</button>
						</div>
					</m.div>
				)}
			</AnimatePresence>
			<p role="alert" className={cn("text-[12.5px] leading-snug", problem ? "pt-3" : "sr-only")}>
				{problem}
			</p>
		</div>
	);
}
