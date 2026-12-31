import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import SeriesPicks from "@/components/pages/Library/parts/SeriesPicks.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn, ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { LIBRARY_KEY, type SeriesDetail } from "@/api/Library/index.ts";
import { seriesIdSet } from "@/api/Trackers/index.ts";
import FormError from "@/components/ui/FormError.tsx";
import { refOf } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { seriesPath } from "../../utils/paths.ts";
import { showToast } from "@/stores/undoStore.ts";
import { Link } from "react-router";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type EntryDialogProps = { detail: SeriesDetail; open: boolean; onClose: () => void };

/** The other series here that is that entry already, as `id_taken` says it. */
function takenBy(cause: unknown): number | null {
	if (ipcCode(cause) !== "id_taken" || !cause || typeof cause !== "object" || !("details" in cause)) return null;
	const { details } = cause;
	return details && typeof details === "object" && "seriesId" in details && typeof details.seriesId === "number" ? details.seriesId : null;
}

function Steps({ detail, onClose }: Omit<EntryDialogProps, "open">): ReactNode {
	const { mode, series } = detail;

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { main } = useSettingsSlice("trackers").value;
	const { mutate, isPending, error } = useMutation({
		mutationFn: (picked: SeriesCard | null): Promise<void> => {
			if (picked) {
				const { provider, id } = refOf(picked);
				return seriesIdSet(series.seriesId ?? 0, provider, id);
			}
			return main === "local" ? Promise.resolve() : seriesIdSet(series.seriesId ?? 0, main, null);
		},
		onSuccess: (_, picked) => {
			onClose();
			showToast({
				key: "series-id",
				tone: "done",
				text: picked ? t("series.id.did", { name: series.title, other: picked.title }) : t("series.id.didNone", { name: series.title }),
			});
			return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		},
	});

	// Constants
	const taken = takenBy(error);

	return (
		<>
			<FormError className="mt-3">{error ? (taken === null ? ipcMessage(error, t("undo.failed")) : t("series.id.taken")) : null}</FormError>
			{taken !== null && (
				<Link to={seriesPath(taken)} onClick={onClose} className={cn(FOCUS_RING, "mt-2 self-start rounded-md text-[13.5px] font-semibold text-primary")}>
					{t("series.id.open")}
				</Link>
			)}
			<div className="-mx-1 mt-1 min-h-0 flex-1 overflow-y-auto px-1 pb-4">
				<SeriesPicks
					mode={mode}
					busy={isPending}
					candidates={[]}
					title={series.title}
					start={series.titleRomaji ?? series.title}
					onPick={(picked): void => mutate(picked)}
				/>
			</div>
			<Footer className="shrink-0 flex-row justify-end gap-2 border-t border-border/60 pt-4">
				<Button type="button" variant="outline" disabled={isPending} onClick={(): void => mutate(null)} className="mr-auto h-9 rounded-full px-4 text-[13px]">
					{t("series.id.none")}
				</Button>
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
			</Footer>
		</>
	);
}

/**
 * Which entry of the main tracker a series is, said by the user (`trackers-rules.md` §4). *None of them* is an answer too: then nobody is
 * asked about it any more.
 *
 * @example
 * ```tsx
 * <EntryDialog detail={detail} open={naming} onClose={() => setNaming(false)} />
 * ```
 */
export default function EntryDialog({ detail, open, onClose }: EntryDialogProps): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.id.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("series.id.body")}</Description>
				</Header>
				<Steps detail={detail} onClose={onClose} />
			</Content>
		</Dialog>
	);
}
