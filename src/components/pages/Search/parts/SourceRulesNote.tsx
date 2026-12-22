import { sourcesPrefsOptions, type Source } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQueries } from "@tanstack/react-query";
import { Link } from "react-router";

import type { ReactNode } from "react";

type SourceRulesNoteProps = {
	/** The mode's sources. Only enabled ones are asked, so only theirs are read. */
	sources: ReadonlyArray<Source>;
};

const LINK = "font-medium text-foreground underline decoration-foreground/40 underline-offset-4 hover:decoration-primary";

/**
 * Says which sources drop releases by their own settings (Trusted only, a seeder floor on the source's sheet), with a link to that sheet.
 *
 * Why: those rules run before the filters above the results, so the Trusted only chip can look off while only trusted releases come back.
 * On Nyaa that is often a fifth of what the source sent.
 *
 * @example
 * ```tsx
 * <SourceRulesNote sources={sources} />
 * ```
 */
export default function SourceRulesNote({ sources }: SourceRulesNoteProps): ReactNode {
	// Constants
	const enabled = sources.filter((source) => source.enabled);

	// Hooks
	const t = useT();
	const prefs = useQueries({
		queries: enabled.map((source) => ({ ...sourcesPrefsOptions(source.id), enabled: isTauriRuntime() })),
	});

	// Constants
	const strict = enabled.flatMap((source, index) => {
		const pref = prefs[index]?.data;
		if (pref === undefined) return [];
		const floor = pref.minSeeders > 0 ? pref.minSeeders : null;
		if (!pref.trustedOnly && floor === null) return [];
		return [{ source, trusted: pref.trustedOnly, floor }];
	});

	if (strict.length === 0) return null;

	return (
		<ul className="m-0 flex list-none flex-col gap-1 p-0 pt-1.5 text-[13px] text-muted-foreground">
			{strict.map(({ source, trusted, floor }) => (
				<li key={source.id}>
					{trusted && floor !== null
						? t("search.rules.both", { name: source.name, n: floor })
						: trusted
							? t("search.rules.trusted", { name: source.name })
							: t("search.rules.seeders", { name: source.name, n: floor ?? 0 })}{" "}
					<Link to={`/Sources?sheet=${encodeURIComponent(source.id)}`} className={LINK}>
						{t("search.rules.change")}
					</Link>
				</li>
			))}
		</ul>
	);
}
