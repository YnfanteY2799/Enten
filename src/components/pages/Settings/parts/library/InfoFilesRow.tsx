import { cn, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { libraryInfoClear } from "@/api/Library/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "motion/react";
import { useMutation } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-45");
const GROW = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 } } as const;

/**
 * The info files (D-88): `.enten/series.json` in the folder of each series. Turning them off asks what to do with the ones there are.
 *
 * Trap: they are of both modes, like the switch.
 *
 * @example
 * ```tsx
 * <InfoFilesRow />
 * ```
 */
export default function InfoFilesRow(): ReactNode {
	// Refs
	const rowRef = useRef<HTMLDivElement>(null);
	const keepRef = useRef<HTMLButtonElement>(null);

	// State
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const { value: library, ready, patch } = useSettingsSlice("library");
	// No query to refresh: none of them reads the info files.
	const { mutate, reset, data, error, isPending } = useMutation({ mutationFn: libraryInfoClear, onSettled: () => close() });

	// Constants
	const open = asking && !library.seriesFile;
	const said =
		data &&
		[
			t("settings.info.gone", { count: data.removed }),
			data.left > 0 && t("settings.info.left", { count: data.left }),
			data.offline > 0 && t("settings.info.offline", { count: data.offline }),
		]
			.filter(Boolean)
			.join(" ");
	const problem = error && (ipcCode(error) === "job_running" ? t("settings.info.job_running") : ipcMessage(error, t("undo.failed")));
	// Turned on again, what was said about the old ones is not true any more.
	const word = library.seriesFile ? null : (problem ?? said);

	// Functions
	function change(on: boolean): void {
		reset();
		setAsking(!on);
		patch({ seriesFile: on });
	}

	/** The question had the focus, and it is gone. */
	function close(): void {
		setAsking(false);
		window.setTimeout(() => rowRef.current?.querySelector<HTMLElement>("[role=switch]")?.focus(), 0);
	}

	// Effects
	// The question is read from here, and Esc answers it.
	useEffect(() => {
		if (open) keepRef.current?.focus();
	}, [open]);

	return (
		<div ref={rowRef} data-info-files className="border-b border-border/50 last:border-b-0">
			<div>
				<SwitchRow
					onChange={change}
					checked={library.seriesFile}
					disabled={!ready}
					title={t("settings.info.title")}
					hint={t("settings.info.hint", { file: ".enten/series.json" })}
				/>
			</div>
			<AnimatePresence initial={false}>
				{open && (
					<m.div
						{...GROW}
						role="group"
						aria-label={t("settings.info.ask")}
						className="overflow-clip [overflow-clip-margin:6px]"
						transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
						onKeyDown={(event): void => {
							if (event.key === "Escape") close();
						}}
					>
						<p className="text-[13.5px] leading-snug font-semibold">{t("settings.info.ask")}</p>
						<p className="mt-1 max-w-[62ch] text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("settings.info.askHint")}</p>
						<div className="mt-3 mb-4 flex flex-wrap gap-2">
							<button
								type="button"
								data-delete-infos
								disabled={isPending}
								onClick={(): void => mutate()}
								className={cn(PILL, "bg-foreground text-background hover:bg-foreground/85")}
							>
								{t("settings.info.delete")}
							</button>
							<button type="button" ref={keepRef} onClick={close} disabled={isPending} className={cn(PILL, "border border-border hover:bg-foreground/5")}>
								{t("settings.info.keep")}
							</button>
						</div>
					</m.div>
				)}
			</AnimatePresence>
			<p role="status" className={cn("text-[12.5px] leading-snug", word ? "pb-3.5" : "sr-only")}>
				{word}
			</p>
		</div>
	);
}
