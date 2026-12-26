import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_KEY, libraryMatch, libraryUnsortedOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { groupUnsorted, type UnsortedGroup } from "../utils/unsorted.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import UnsortedGroupCard from "./UnsortedGroupCard.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useMemo, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/**
 * *Unsorted*: the files Enten is not sure of, with *Pick series* for each name. A pick is remembered, so the next file with that name
 * goes to the right series by itself.
 *
 * @example
 * ```tsx
 * <UnsortedDialog mode="anime" open={open} onOpenChange={setOpen} />
 * ```
 */
export default function UnsortedDialog({ mode, open, onOpenChange }: { mode: Mode; open: boolean; onOpenChange: (open: boolean) => void }): ReactNode {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data } = useQuery({ ...libraryUnsortedOptions(mode), enabled: open && isTauriRuntime() });
	const { mutate, isPending, error, reset } = useMutation({
		mutationFn: ({ group, series }: { group: UnsortedGroup; series: SeriesCard }) =>
			libraryMatch(
				mode,
				group.files.map(({ file }) => file.id),
				series.anilistId,
			),
		onSuccess: ({ linked }, { series }) => {
			showToast({ key: "library-match", tone: "done", text: t("library.unsorted.linked", { count: linked, name: series.title }) });
			return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		},
	});

	// Memoized Constants
	const groups = useMemo(() => groupUnsorted(data ?? []), [data]);

	// Functions
	function setOpen(next: boolean): void {
		if (!next) reset();
		onOpenChange(next);
	}

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<Content
				open={open}
				onOpenChange={setOpen}
				position="center"
				size="lg"
				dismissible
				backdrop="blur"
				className="flex max-h-[min(760px,85dvh)] flex-col gap-4"
			>
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.unsorted.title")}</Title>
					<Description className="mt-2 text-[14px] leading-relaxed text-muted-foreground">{t("library.unsorted.body")}</Description>
				</Header>
				<FormError>{error ? ipcMessage(error, t("library.unsorted.failed")) : null}</FormError>
				{groups.length > 0 ? (
					<ul className="m-0 mt-4 flex min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto p-0.5">
						{groups.map((group) => (
							<UnsortedGroupCard
								key={group.key}
								mode={mode}
								group={group}
								busy={isPending}
								onPick={(picked, series): void => mutate({ group: picked, series })}
							/>
						))}
					</ul>
				) : (
					<p role="status" className="py-6 text-[14px] text-muted-foreground">
						{t("library.unsorted.empty")}
					</p>
				)}
				<Footer className="shrink-0 justify-end">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("library.unsorted.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
