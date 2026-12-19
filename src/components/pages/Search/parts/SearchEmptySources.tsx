import Button from "@/components/ui/animated/form/button/index.tsx";
import { pathForId } from "@/components/ui/sidebar/utils/utils.ts";
import { useNavigate } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * No installed sources — Search has nowhere to fan out.
 *
 * @example
 * ```tsx
 * {sources.length === 0 && <SearchEmptySources />}
 * ```
 */
export default function SearchEmptySources(): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	return (
		<div className="rounded-[28px] border border-dashed border-border px-8 py-12 text-center max-md:px-5">
			<h2 className="font-heading text-[24px] leading-tight font-bold">{t("search.empty.sources.title")}</h2>
			<p className="mx-auto mt-3 max-w-[48ch] text-[14px] leading-relaxed text-muted-foreground">{t("search.empty.sources.body")}</p>
			<div className="mt-6">
				<Button size="lg" className="h-11 rounded-full px-5" onClick={(): void => void navigate(pathForId("sources"))}>
					{t("search.empty.sources.cta")}
				</Button>
			</div>
		</div>
	);
}
