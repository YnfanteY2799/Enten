import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { calledOf, candidatesOf, filesOf, type UnsortedGroup } from "../../utils/unsorted.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SeriesPicks from "../SeriesPicks.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type OneSeriesDialogProps = {
	mode: Mode;
	/** The names that are ticked. */
	groups: ReadonlyArray<UnsortedGroup>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onPick: (series: SeriesCard) => void;
};

/** Suggestions shown: with many names there are many, and the search is quicker. */
const MOST = 12;

/**
 * One series for several names, when each release calls it something else.
 *
 * @example
 * ```tsx
 * <OneSeriesDialog mode="anime" groups={ticked} open={asking} onOpenChange={setAsking} onPick={giveAll} />
 * ```
 */
export default function OneSeriesDialog({ mode, groups, open, onOpenChange, onPick }: OneSeriesDialogProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const names = groups.map((group) => calledOf(group, t));

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				open={open}
				onOpenChange={onOpenChange}
				position="center"
				size="lg"
				dismissible
				backdrop="blur"
				className="flex max-h-[min(720px,85dvh)] flex-col"
			>
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">
						{t("library.unsorted.one.title", { count: filesOf(groups) })}
					</Title>
					<Description title={names.join("\n")} className="mt-2 line-clamp-2 text-[14px] leading-relaxed text-muted-foreground">
						{names.join(" · ")}
					</Description>
				</Header>
				<div className="mt-2 min-h-0 flex-1 overflow-y-auto p-0.5">
					<SeriesPicks mode={mode} title={names[0] ?? ""} candidates={candidatesOf(groups).slice(0, MOST)} busy={false} onPick={onPick} />
				</div>
				<Footer className="shrink-0 justify-end">
					<Close
						render={
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
								{t("dialog.close")}
							</Button>
						}
					/>
				</Footer>
			</Content>
		</Dialog>
	);
}
