import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SourcesSummary } from "../utils/index.ts";
import type { ReactNode } from "react";

function Accent({ children }: { children: ReactNode }): ReactNode {
	return <em className="text-primary not-italic">{children}</em>;
}

function statusTailKey(summary: SourcesSummary): "sources.hero.title.tail.failing" | "sources.hero.title.tail.slow" | "sources.hero.title.tail.ok" {
	if (summary.failing > 0) return "sources.hero.title.tail.failing";
	if (summary.slow > 0) return "sources.hero.title.tail.slow";
	return "sources.hero.title.tail.ok";
}

function statusTailCount(summary: SourcesSummary): number {
	if (summary.failing > 0) return summary.failing;
	if (summary.slow > 0) return summary.slow;
	return 0;
}

/**
 * The hero sentence. Five variants, picked by how the sources stand:
 * none installed, all resting, none checked yet, some failing or slow, or all answering.
 *
 * Trap: "failing" counts only enabled sources, so a rested source that last failed never turns the sentence red.
 *
 * @example
 * ```tsx
 * <h2><HeroTitle summary={summarize(sources)} checked /></h2>
 * ```
 */
export default function HeroTitle({ summary, checked }: { summary: SourcesSummary; checked: boolean }): ReactNode {
	// Hooks
	const t = useT();

	if (summary.total === 0) {
		return (
			<>
				{t("sources.hero.title.empty.lead")} <Accent>{t("sources.hero.title.empty.accent")}</Accent> {t("sources.hero.title.empty.trail")}
			</>
		);
	}

	if (summary.on === 0) {
		return (
			<>
				{t("sources.hero.title.resting.lead")} <Accent>{t("sources.hero.title.resting.accent")}</Accent> {t("sources.hero.title.resting.trail")}
			</>
		);
	}

	// Nothing has been asked yet, so nothing can be said about answering.
	if (!checked) {
		return (
			<>
				{t("sources.hero.title.active", { on: summary.on })} <Accent>{t("sources.hero.title.tail.unchecked")}</Accent>
			</>
		);
	}

	const tailKey = statusTailKey(summary);
	const tail = tailKey === "sources.hero.title.tail.ok" ? t(tailKey) : t(tailKey, { count: statusTailCount(summary) });
	return (
		<>
			{t("sources.hero.title.active", { on: summary.on })} <Accent>{tail}</Accent>
		</>
	);
}
