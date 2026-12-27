import Button from "@/components/ui/animated/form/button/index.tsx";
import { pickUp, waitingMinutes } from "../../utils/shelf.ts";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../../utils/pointed.ts";
import { cn } from "@/utils/functions/helpers.ts";
import StagePicture from "./StagePicture.tsx";
import StageNow from "./StageNow.tsx";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LibraryStageProps = {
	mode: Mode;
	/** The whole library of the mode, whatever is filtered. `null` until it is read: a zero would be a lie. */
	items: ReadonlyArray<LibraryItem> | null;
	edits: LibraryEdits;
	/** Its picture is the card under the pointer or the focus (`library.hoverCard`). */
	follows: boolean;
	scanning: boolean;
	onScan: () => void;
};

const NOTHING: ReadonlyArray<LibraryItem> = [];

/**
 * The top of the Library (D-80), from edge to edge: how the shelf stands, and the series you left off at, which gives its place to the one you
 * point at. It is as tall with one series as with a thousand.
 *
 * @example
 * ```tsx
 * <LibraryStage mode="anime" items={items} edits={edits} follows scanning={false} onScan={scan} />
 * ```
 */
export default function LibraryStage({ mode, items, edits, follows, scanning, onScan }: LibraryStageProps): ReactNode {
	// Hooks
	const t = useT();
	const pointed = usePointed((state) => state.pointed);

	// Constants
	const all = items ?? NOTHING;
	const found = follows && pointed !== null ? all.find((item) => item.seriesId === pointed) : undefined;
	const shown = found ?? pickUp(all);
	const open = all.filter((item) => item.status === "current" || item.status === "repeating").length;
	const waiting = all.reduce((sum, item) => sum + item.waiting, 0);
	const hours = Math.round(waitingMinutes(all) / 60);

	return (
		<header data-library-stage className="relative isolate -mx-10 h-111.5 overflow-hidden max-md:-mx-4 2xl:-mx-14">
			<StagePicture items={all} shown={shown} />
			<div className="absolute top-7.5 left-10 w-[min(32.5rem,52%)] max-lg:w-[46%] max-md:left-4 max-md:w-[calc(100%-2rem)] 2xl:left-14">
				<p className="text-[13px] text-muted-foreground tabular-nums">
					{t("nav.library")} <span lang="ja">書庫</span>
					{` · ${items === null ? t("library.eyebrow.reading", { mode }) : t("library.stage.waiting", { mode, count: waiting })}`}
					{hours > 0 && <span className="max-lg:hidden">{` · ${t("library.stage.hours", { count: hours })}`}</span>}
				</p>
				<h1 className="mt-2 font-heading text-[46px] leading-[1.12] font-bold tracking-[-0.01em] text-balance max-lg:text-[30px]">
					{shown ? (
						<>
							{t("library.stage.shelf", { count: all.length })} <span className="text-primary">{t("library.stage.open", { count: open })}</span>
						</>
					) : (
						t("nav.library")
					)}
				</h1>
			</div>
			<Button
				size="lg"
				variant="ghost"
				onClick={onScan}
				disabled={scanning}
				className="absolute top-6 right-10 h-10 rounded-full bg-background/85 px-4 text-[13.5px] hover:bg-background max-md:top-auto max-md:right-4 max-md:bottom-10 2xl:right-14"
			>
				<ArrowsClockwiseIcon weight="bold" className={cn(scanning && "motion-safe:animate-spin")} />
				{t(scanning ? "library.scan.busy" : "library.scan.now")}
			</Button>
			{shown && <StageNow item={shown} edits={edits} pointed={found !== undefined} />}
		</header>
	);
}
