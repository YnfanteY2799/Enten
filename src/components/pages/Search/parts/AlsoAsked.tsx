import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type AlsoAskedProps = {
	/** What the sources were asked besides the words that were typed. */
	also: ReadonlyArray<string>;
	/** Only the typed words were asked, because the user wanted that. */
	exact: boolean;
	onExactChange: (exact: boolean) => void;
};

const LINK =
	"rounded-sm font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Says what else the sources were asked (F187): the episode counted the other way, and the other names of the series. One press asks only the
 * typed words, and one more goes back.
 *
 * @example
 * ```tsx
 * <AlsoAsked also={["Frieren S02E02"]} exact={false} onExactChange={setExact} />
 * ```
 */
export default function AlsoAsked({ also, exact, onExactChange }: AlsoAskedProps): ReactNode {
	// Hooks
	const t = useT();

	if (also.length === 0 && !exact) return null;

	return (
		<p className="pt-1.5 text-[13px] text-muted-foreground">
			{exact ? (
				t("search.also.exact")
			) : (
				<>
					{t("search.also.lead")}{" "}
					{also.map((words, index) => (
						<span key={words}>
							{index > 0 && <span aria-hidden> · </span>}
							<span className="text-foreground/85">{words}</span>
						</span>
					))}
				</>
			)}{" "}
			<button type="button" onClick={(): void => onExactChange(!exact)} className={cn(LINK, "ml-1.5")}>
				{t(exact ? "search.also.more" : "search.also.only")}
			</button>
		</p>
	);
}
