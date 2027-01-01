import { libraryImportLook, type ListLook } from "@/api/Library/index.ts";
import { cn, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMutation } from "@tanstack/react-query";
import { open } from "@tauri-apps/plugin-dialog";
import ImportDialog from "./ImportDialog.tsx";

import type { ReactNode } from "react";

/** What a file has, and where it is. */
export type PickedList = { path: string; look: ListLook };

/**
 * *Read a list* (D-93): asks for a file, and shows what is in it before anything is written.
 *
 * @example
 * ```tsx
 * <ListImportRow />
 * ```
 */
export default function ListImportRow(): ReactNode {
	// Hooks
	const t = useT();
	// No query to refresh: it only looks at the file. `ImportDialog` writes, and refreshes the library.
	const { mutate, data, error, isPending, reset } = useMutation({
		mutationFn: async (): Promise<PickedList | null> => {
			const path = await open({
				multiple: false,
				title: t("settings.list.pick"),
				filters: [{ name: t("settings.list.files"), extensions: ["json", "csv", "xml", "gz"] }],
			});
			return typeof path === "string" ? { path, look: await libraryImportLook(path) } : null;
		},
	});

	return (
		<div data-list-import className="border-b border-border/50 py-3.5 last:border-b-0">
			<div className="flex items-center justify-between gap-6">
				<div className="min-w-0">
					<h4 className="text-[13.5px] font-medium">{t("settings.list.import")}</h4>
					<p className="mt-0.5 max-w-[62ch] text-[12px] leading-snug text-pretty text-muted-foreground">{t("settings.list.importHint")}</p>
				</div>
				<button
					type="button"
					disabled={isPending}
					onClick={(): void => mutate()}
					className={cn(
						FOCUS_RING,
						"h-8 shrink-0 rounded-full border border-border px-4 text-[13px] font-medium transition-colors hover:bg-foreground/5 disabled:opacity-45",
					)}
				>
					{t(isPending ? "settings.list.looking" : "settings.list.importOpen")}
				</button>
			</div>
			<p role="alert" className={cn("text-[12.5px] leading-snug text-destructive", error ? "pt-3" : "sr-only")}>
				{error && (ipcCode(error) === "list_unreadable" ? t("settings.list.unreadable") : ipcMessage(error, t("undo.failed")))}
			</p>
			<ImportDialog picked={data ?? null} onClose={reset} />
		</div>
	);
}
