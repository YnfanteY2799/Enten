import { trackersSetClientId, trackersStatusOptions } from "@/api/Trackers/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretDownIcon } from "@phosphor-icons/react";
import { showToast } from "@/stores/undoStore.ts";
import { useState, type ReactNode } from "react";
import TextField from "../TextField.tsx";

/**
 * *Use my own client ID* for MyAnimeList, folded away: for the day Enten's is missing or blocked. The field only writes. What is kept is
 * never shown again.
 *
 * @example
 * ```tsx
 * <ClientIdRow own={status?.malClient === "own"} />
 * ```
 */
export default function ClientIdRow({ own }: { own: boolean }): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { mutate, isPending } = useMutation({
		mutationFn: trackersSetClientId,
		onSuccess: (status) => client.setQueryData(trackersStatusOptions.queryKey, status),
		onError: (cause) =>
			showToast({
				key: "trackers",
				tone: "error",
				text: ipcCode(cause) === "invalid_args" ? t("trackers.client.wrong") : t("trackers.client.failed", { error: ipcMessage(cause, t("undo.failed")) }),
			}),
	});

	return (
		<div className="border-b border-border/50 last:border-b-0">
			<button
				type="button"
				aria-expanded={open}
				onClick={(): void => setOpen((prev) => !prev)}
				className={cn(FOCUS_RING, "flex w-full items-center gap-2 rounded-md py-3.5 text-left text-[13.5px] font-medium text-foreground")}
			>
				{t("trackers.client")}
				<CaretDownIcon
					aria-hidden
					weight="bold"
					className={cn("size-3.5 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")}
				/>
			</button>
			{open && (
				<SettingRow title={t("trackers.client.field")} hint={t(own ? "trackers.client.kept" : "trackers.client.hint")}>
					{own ? (
						<Button type="button" variant="outline" disabled={isPending} className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => mutate(null)}>
							{t("trackers.client.remove")}
						</Button>
					) : (
						<TextField
							value=""
							type="password"
							disabled={isPending}
							ariaLabel={t("trackers.client.field")}
							placeholder={t("trackers.client.new")}
							onCommit={(id): void => mutate(id.trim())}
						/>
					)}
				</SettingRow>
			)}
		</div>
	);
}
