import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Link } from "react-router";

import type { ReactNode } from "react";

const LINK = "font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary";

/**
 * *Other ways in* (RC-11): a sentence of routes into a series besides typing its name.
 *
 * Trap: only screens that exist are linked. The RC's *Find from a screenshot* (F56) and *For you* (F57) join when they are built.
 *
 * @example
 * ```tsx
 * <OtherWaysIn />
 * ```
 */
export default function OtherWaysIn(): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p className="text-[14.5px] text-muted-foreground">
			{t("search.ways.lead")}{" "}
			<Link to="/Calendar" className={LINK}>
				{t("search.ways.season")}
			</Link>
			{" · "}
			<Link to="/Following" className={LINK}>
				{t("search.ways.following")}
			</Link>
			{" · "}
			<Link to="/Sources" className={LINK}>
				{t("search.ways.sources")}
			</Link>
		</p>
	);
}
