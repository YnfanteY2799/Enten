import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_KEY, libraryRestore, removedOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import RemovedRow from "./RemovedRow.tsx";

import type { RemovedSeries } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

function RemovedBody({ mode }: { mode: Mode }): ReactNode {
	// State
	/** What was brought back here. It stays in the list, so nothing moves under the pointer. */
	const [back, setBack] = useState<ReadonlyArray<RemovedSeries>>([]);
	const [busy, setBusy] = useState<number | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data, error, isPending } = useQuery({ ...removedOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const isBack = new Set(back.map(({ seriesId }) => seriesId));
	const rows = [...(data ?? []).filter(({ seriesId }) => !isBack.has(seriesId)), ...back].sort((a, b) => b.removedAt - a.removedAt);
	const said = back[back.length - 1];

	// Functions
	async function bringBack(gone: RemovedSeries): Promise<void> {
		if (busy !== null || isBack.has(gone.seriesId)) return;
		setBusy(gone.seriesId);
		setProblem(null);
		try {
			await libraryRestore(gone.seriesId);
			setBack((now) => [...now, gone]);
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
		} catch (cause) {
			setProblem(ipcMessage(cause, t("library.removed.failed")));
		} finally {
			setBusy(null);
		}
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.removed.title")}</Title>
				<Description className="mt-2 pb-4 text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("library.removed.body")}</Description>
			</Header>
			{rows.length > 0 ? (
				<ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto border-y border-border/60 px-0.5">
					{rows.map((gone) => (
						<RemovedRow
							gone={gone}
							mode={mode}
							key={gone.seriesId}
							back={isBack.has(gone.seriesId)}
							busy={busy === gone.seriesId}
							onBack={(): void => void bringBack(gone)}
						/>
					))}
				</ul>
			) : (
				!isPending && !error && <p className="py-6 text-[14px] text-muted-foreground">{t("library.removed.empty")}</p>
			)}
			<FormError className="shrink-0 pt-3">{problem ?? (error && !data ? ipcMessage(error, t("library.removed.unread")) : null)}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				<p role="status" className="mr-auto min-w-0 flex-1 text-[13.5px] text-pretty">
					{said && t(said.files > 0 ? "library.removed.did" : "library.removed.did.noFiles", { name: said.title })}
				</p>
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("dialog.close")}
						</Button>
					}
				/>
			</Footer>
		</>
	);
}

/**
 * *Recently removed* (D-96): the series that were taken out of the library, with a way back for each. It comes back with its progress, its score, its
 * notes and its categories. Files that went to the recycle bin have to come from there.
 *
 * @example
 * ```tsx
 * <RemovedDialog mode="anime" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function RemovedDialog({ mode, open, onOpenChange }: { mode: Mode; open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="xl"
				open={open}
				dismissible
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="flex max-h-[min(760px,85dvh)] flex-col"
			>
				{open && <RemovedBody key={mode} mode={mode} />}
			</Content>
		</Dialog>
	);
}
