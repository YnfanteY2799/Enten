import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import UnsortedGroupCard from "@/components/pages/Library/parts/UnsortedGroupCard.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { LIBRARY_KEY, libraryMatch } from "@/api/Library/index.ts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { refOf } from "@/utils/functions/seriesRef.ts";
import { seriesPath } from "../utils/paths.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

import type { UnsortedGroup } from "@/components/pages/Library/utils/unsorted.ts";
import type { LibraryFile, SeriesDetail } from "@/api/Library/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type WrongSeriesDialogProps = { detail: SeriesDetail; files: ReadonlyArray<LibraryFile>; open: boolean; onClose: () => void };

/**
 * *These files are another series*: names the right one for every file of this page. The pick is remembered for files with those names.
 *
 * @example
 * ```tsx
 * <WrongSeriesDialog detail={detail} files={files} open={moving} onClose={() => setMoving(false)} />
 * ```
 */
export default function WrongSeriesDialog({ detail, files, open, onClose }: WrongSeriesDialogProps): ReactNode {
	const { mode, series } = detail;

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const client = useQueryClient();
	const { mutate, isPending, error, reset } = useMutation({
		mutationFn: async (to: SeriesCard) =>
			libraryMatch(
				mode,
				files.map((file) => file.id),
				refOf(to),
			),
		onSuccess: async ({ linked, seriesId }, to) => {
			showToast({ key: "library-match", tone: "done", text: t("library.unsorted.linked", { count: linked, name: to.title }) });
			onClose();
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			void navigate(seriesPath(seriesId), { replace: true });
		},
	});

	// Constants
	const group: UnsortedGroup = {
		key: "wrong",
		title: series.titleRomaji ?? series.title,
		season: null,
		candidates: [],
		files: files.map((file) => ({ file, candidates: [], parsed: { kind: mode, title: series.title, altTitles: [], isBatch: false, extras: [] } })),
	};

	// Functions
	function onOpenChange(next: boolean): void {
		if (next) return;
		reset();
		onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content open={open} onOpenChange={onOpenChange} position="center" size="lg" dismissible backdrop="blur" className="max-h-[min(720px,85dvh)]">
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.wrong.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("series.wrong.body")}</Description>
				</Header>
				<FormError>{error ? ipcMessage(error, t("library.unsorted.failed")) : null}</FormError>
				<ul className="m-0 mt-4 min-h-0 flex-1 list-none overflow-y-auto p-0.5">
					<UnsortedGroupCard mode={mode} group={group} busy={isPending} onPick={(_, to): void => mutate(to)} />
				</ul>
				<Footer className="shrink-0 justify-end">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("series.cancel")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
