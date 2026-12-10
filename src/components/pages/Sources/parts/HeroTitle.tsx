import { numberWord, statusTail } from "../utils/sourcesSummary.ts";

import type { SourcesSummary } from "../utils/types.ts";
import type { ReactNode } from "react";

function Accent({ children }: { children: ReactNode }): ReactNode {
	return <em className="text-primary not-italic">{children}</em>;
}

/**
 * The hero sentence. Four variants, picked by how the sources stand:
 * none installed, all resting, some failing or slow, or all answering.
 *
 * Trap: "failing" counts only enabled sources, so a rested source that last failed never turns the sentence red.
 *
 * @example
 * ```tsx
 * <h2><HeroTitle summary={summarize(sources)} /></h2>
 * ```
 */
export default function HeroTitle({ summary }: { summary: SourcesSummary }): ReactNode {
	if (summary.total === 0) {
		return (
			<>
				Nothing here yet. <Accent>Add a repository</Accent> to begin.
			</>
		);
	}

	if (summary.on === 0) {
		return (
			<>
				Every source is resting. <Accent>Turn one on</Accent> to search.
			</>
		);
	}

	return (
		<>
			{numberWord(summary.on)} {summary.on === 1 ? "source" : "sources"} on, <Accent>{statusTail(summary)}</Accent>
		</>
	);
}
