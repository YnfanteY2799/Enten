import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import { cn, formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { seenBytes, seenLine, sizeOf } from "../../utils/space.ts";
import { diskStatus } from "@/api/Torrents/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { isJust, SEEN } from "../../utils/stand.ts";
import { useQuery } from "@tanstack/react-query";
import { MAIN_PILL, QUIET_PILL } from "./classes.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type HeroSpaceProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	/** The filter in the address, from `filterText`. */
	filtered: string;
	/** Shows only what has something watched in it, or everything again. */
	onSeen: () => void;
	/** The shelf goes from the largest to the smallest. */
	bySize: boolean;
	onBySize: () => void;
};

const REFRESH_MS = 60_000;
const GB = 1024 ** 3;

/**
 * *Space* in words: how much the library takes, how much of that you watched already, and how full the drive is.
 *
 * @example
 * ```tsx
 * <HeroSpace mode="anime" items={items} filtered="" onSeen={toggle} bySize={false} onBySize={sort} />
 * ```
 */
export default function HeroSpace({ mode, items, filtered, onSeen, bySize, onBySize }: HeroSpaceProps): ReactNode {
	// Hooks
	const t = useT();
	// The same answer Downloads and Home keep.
	const { data: disk } = useQuery({ queryKey: ["disk-status"], queryFn: diskStatus, enabled: isTauriRuntime(), refetchInterval: REFRESH_MS });

	// Constants
	const here = items.filter(({ bytes }) => bytes > 0);
	const seen = sizeOf(here, seenBytes);
	const only = isJust(filtered, SEEN);

	return (
		<section aria-label={t("library.hero.view.space")}>
			<InkHeroCopy
				titleAs="h2"
				descriptionOnMobile
				eyebrow={t("library.hero.view.space")}
				title={
					<>
						<span className="block">{t("library.space.size", { mode, size: formatSizeBytes(sizeOf(here)) })}</span>
						<InkAccent>{t("library.space.in", { count: here.length })}</InkAccent>
					</>
				}
			>
				{seenLine(seen, sizeOf(here), mode, t)}
			</InkHeroCopy>
			{disk && disk.totalGb > 0 && (
				<div className={cn(SMALL_TEXT_WASH, "mt-3 w-full max-w-sm text-[13px] font-medium text-foreground/85 tabular-nums")}>
					<DitherProgress motion="still" fraction={1 - disk.freeGb / disk.totalGb} label={t("library.space.drive")} className="mb-1.5 text-primary" />
					{t("library.space.free", { free: formatSizeBytes(disk.freeGb * GB), total: formatSizeBytes(disk.totalGb * GB) })}
				</div>
			)}
			<div className="mt-4 flex flex-wrap items-center gap-2">
				{seen > 0 && (
					<button type="button" data-seen aria-pressed={only} onClick={onSeen} className={MAIN_PILL}>
						{t(only ? "library.hero.showAll" : "library.space.showSeen", { mode })}
					</button>
				)}
				<button type="button" data-by-size aria-pressed={bySize} onClick={onBySize} className={cn(QUIET_PILL, bySize && "border-primary text-primary")}>
					{t("library.space.largest")}
				</button>
			</div>
		</section>
	);
}
