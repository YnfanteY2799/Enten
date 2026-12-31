import SeriesCover from "@/components/pages/Series/parts/SeriesCover.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { roleText } from "../utils/words.ts";

import type { PersonWork } from "@/api/People/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type WorkGridProps = {
	id: string;
	title: string;
	mode: Mode;
	works: ReadonlyArray<PersonWork>;
};

/**
 * The series someone worked on, as covers with their part and the year. A voice actor's say who they were.
 *
 * @example
 * ```tsx
 * <WorkGrid id="person-mine" title="In your anime" mode="anime" works={mine} />
 * ```
 */
export default function WorkGrid({ id, title, mode, works }: WorkGridProps): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(works.length);
	const { open, opening } = useOpenSeries();

	if (works.length === 0) return null;

	return (
		<section aria-labelledby={id}>
			<h2 id={id} className="font-heading text-[22px] leading-tight font-bold">
				{title}
			</h2>
			<ul
				ref={keys.ref}
				aria-labelledby={id}
				onKeyDown={keys.onKeyDown}
				className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-5 gap-y-6 p-0"
			>
				{works.map(({ role, character, series }, index) => (
					<li key={seriesKey(series)} className="min-w-0">
						<button
							type="button"
							data-shelf-link
							aria-busy={opening === seriesKey(series)}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => void open(series, mode)}
							className={cn(FOCUS_RING, "group/work block w-full rounded-[16px] text-left")}
						>
							<SeriesCover
								series={series}
								className={cn(
									"aspect-2/3 w-full rounded-[16px] shadow-none transition-[translate,opacity] duration-200 ease-out group-hover/work:-translate-y-1 group-focus-visible/work:-translate-y-1 motion-reduce:transition-none",
									opening === seriesKey(series) && "opacity-60",
								)}
							/>
							<span title={series.title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">
								{series.title}
							</span>
							<span className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">
								{[character ?? roleText(role, t), series.year].filter(Boolean).join(" · ")}
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
