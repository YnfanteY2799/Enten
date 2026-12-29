import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { libraryExport, type ListFormat } from "@/api/Library/index.ts";
import { cn, ipcMessage } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, m } from "motion/react";
import { save } from "@tauri-apps/plugin-dialog";

import type { Mode } from "@/types/common.ts";

const PILL = cn(FOCUS_RING, "h-8 rounded-full px-4 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-45");
const GROW = { initial: { opacity: 0, height: 0 }, animate: { opacity: 1, height: "auto" }, exit: { opacity: 0, height: 0 } } as const;
const ENDINGS: Record<ListFormat, string> = { json: "json", csv: "csv", mal: "xml" };
const FORMATS: ReadonlyArray<ListFormat> = ["json", "csv", "mal"];

/**
 * *Save your list* (D-93): the library as JSON, CSV or the XML of MyAnimeList, of this mode or of both.
 *
 * @example
 * ```tsx
 * <ListExportRow mode={mode} />
 * ```
 */
export default function ListExportRow({ mode }: { mode: Mode }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);
	const [format, setFormat] = useState<ListFormat>("json");
	const [what, setWhat] = useState<"mode" | "both">("mode");

	// Hooks
	const t = useT();
	const id = useId();
	const { mutate, data, error, isPending, reset } = useMutation({
		mutationFn: async () => {
			const both = what === "both" && format !== "mal";
			const day = new Date().toISOString().slice(0, 10);
			const path = await save({
				title: t("settings.list.where"),
				defaultPath: `enten-${both ? "library" : mode}-${day}.${ENDINGS[format]}`,
				filters: [{ name: t(`settings.list.format.${format}`), extensions: [ENDINGS[format]] }],
			});
			return path === null ? null : libraryExport(path, format, both ? ["anime", "manga"] : [mode]);
		},
	});

	return (
		<div data-list-export className="border-b border-border/50 py-3.5 last:border-b-0">
			<div className="flex items-center justify-between gap-6">
				<div className="min-w-0">
					<h4 className="text-[13.5px] font-medium">{t("settings.list.export")}</h4>
					<p className="mt-0.5 max-w-[62ch] text-[12px] leading-snug text-pretty text-muted-foreground">{t("settings.list.exportHint")}</p>
				</div>
				<button
					type="button"
					aria-expanded={open}
					aria-controls={id}
					onClick={(): void => setOpen(!open)}
					className={cn(PILL, "shrink-0 border border-border hover:bg-foreground/5")}
				>
					{t("settings.list.exportOpen")}
				</button>
			</div>
			<AnimatePresence initial={false}>
				{open && (
					<m.div id={id} {...GROW} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }} className="overflow-clip [overflow-clip-margin:4px]">
						<div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-4">
							<Segmented
								value={format}
								aria-label={t("settings.list.format")}
								options={FORMATS.map((value) => ({ value, label: t(`settings.list.format.${value}`) }))}
								onValueChange={(next): void => {
									reset();
									setFormat(next);
								}}
							/>
							{format !== "mal" && (
								<Segmented
									value={what}
									aria-label={t("settings.list.what")}
									options={[
										{ value: "mode", label: t(`settings.general.mode.${mode}`) },
										{ value: "both", label: t("settings.list.both") },
									]}
									onValueChange={setWhat}
								/>
							)}
						</div>
						<p className="mt-2.5 max-w-[66ch] text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t(`settings.list.about.${format}`)}</p>
						<button
							type="button"
							data-list-save
							disabled={isPending}
							onClick={(): void => mutate()}
							className={cn(PILL, "mt-3 mb-0.5 bg-foreground text-background hover:bg-foreground/85")}
						>
							{t(isPending ? "settings.list.saving" : "settings.list.save")}
						</button>
					</m.div>
				)}
			</AnimatePresence>
			<div role="status" className="text-[12.5px] leading-relaxed">
				{data && (
					<p className="pt-3">
						{t("settings.list.saved", { count: data.series })}{" "}
						<button
							type="button"
							onClick={(): void => void revealFiles(data.path, t("series.file.gone"))}
							className={cn(FOCUS_RING, "rounded font-medium text-primary underline-offset-4 hover:underline")}
						>
							{t("settings.list.show")}
						</button>
						{data.left.length > 0 && (
							<span className="block text-muted-foreground">
								{t("settings.list.noMal", { count: data.left.length, names: data.left.slice(0, 5).join(", ") })}
							</span>
						)}
					</p>
				)}
			</div>
			<p role="alert" className={cn("text-[12.5px] leading-snug text-destructive", error ? "pt-3" : "sr-only")}>
				{error && ipcMessage(error, t("undo.failed"))}
			</p>
		</div>
	);
}
