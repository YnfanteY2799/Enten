import useAddTorrent from "@/components/pages/Downloads/utils/useAddTorrent.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import { TORRENT_LISTS_KEY } from "@/api/Torrents/index.ts";
import { DIRECT_LISTS_KEY } from "@/api/Direct/index.ts";
import { FileArrowUpIcon, LinkSimpleIcon } from "@phosphor-icons/react";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useQueryClient } from "@tanstack/react-query";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { EMPTY_ACTION } from "../utils/looks.ts";
import { useState, type ReactNode } from "react";
import WidgetCard from "./WidgetCard.tsx";

import type { HomeBlock } from "@/api/Home/index.ts";

/**
 * Adds a download from Home: paste a magnet or a link to a file, or pick a .torrent. The Safety Check reads it first, and asks when it found
 * something, as everywhere else.
 *
 * @example
 * ```tsx
 * <WidgetAdd block={block} quiet={false} />
 * ```
 */
export default function WidgetAdd({ block, quiet }: { block: HomeBlock; quiet: boolean }): ReactNode {
	// State
	const [link, setLink] = useState<string>("");

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const add = useAddTorrent({
		mode: block.mode,
		onReport: (): void => undefined,
		onClose: (): void => setLink(""),
		onAdded: (): void => {
			for (const queryKey of [TORRENT_LISTS_KEY, DIRECT_LISTS_KEY]) void client.invalidateQueries({ queryKey });
			showToast({ key: "home-widget-add", tone: "done", text: t("home.widget.add.done") });
		},
	});

	// Constants
	const value = link.trim();

	// Functions
	function submit(): void {
		if (quiet || value === "" || add.busy) return;
		void add.begin(/^https?:\/\//i.test(value) ? { url: value } : { magnet: value });
	}

	return (
		<WidgetCard block={block} more={{ to: "/Downloads", label: t("home.widget.downloads.open") }} className="gap-3">
			<form
				onSubmit={(event): void => {
					event.preventDefault();
					submit();
				}}
				className="flex flex-col gap-3 @lg:flex-row"
			>
				<span className="relative block min-w-0 flex-1">
					<LinkSimpleIcon aria-hidden weight="bold" className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
					<input
						type="text"
						value={link}
						readOnly={quiet}
						spellCheck={false}
						autoComplete="off"
						disabled={add.busy}
						aria-label={t("downloads.add.linkLabel")}
						placeholder={t("downloads.add.linkPlaceholder")}
						onChange={(event): void => {
							setLink(event.target.value);
							add.clearError();
						}}
						className={cn(FIELD_CLASS, "h-11 w-full pr-4 pl-11 text-[14px]")}
					/>
				</span>
				<span className="flex flex-wrap items-center gap-2">
					<button
						type="submit"
						disabled={add.busy || value === ""}
						className={cn(
							FOCUS_RING,
							"hover:bg-primary-hover inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors disabled:opacity-45 @lg:h-11",
						)}
					>
						{t(add.busy ? "downloads.add.busy" : "home.widget.add.go")}
					</button>
					<button type="button" disabled={add.busy} onClick={(): void => void add.browse()} className={cn(EMPTY_ACTION, "@lg:h-11")}>
						<FileArrowUpIcon aria-hidden weight="duotone" className="size-4 text-primary" />
						{t("home.widget.add.file")}
					</button>
				</span>
			</form>
			{/* What went wrong takes the place of the hint, so the card keeps its height. */}
			{add.error ? (
				<FormError className="text-[13px]">{add.error}</FormError>
			) : (
				<p className="text-[12.5px] text-pretty text-muted-foreground">{t("home.widget.add.hint")}</p>
			)}
			<GetConfirmDialog
				pending={add.pending}
				busy={add.busy}
				error={add.confirmError}
				onConfirm={(): void => void add.confirm()}
				onCancel={add.cancelPending}
			/>
		</WidgetCard>
	);
}
