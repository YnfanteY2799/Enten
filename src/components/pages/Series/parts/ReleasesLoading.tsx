import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Kaeru from "@/components/ui/kaeru/Kaeru.tsx";
import { m, useReducedMotion } from "motion/react";

import type { ReactNode } from "react";

/**
 * The release picker while the sources are asked: Kaeru goes through his card index.
 *
 * @example
 * ```tsx
 * <ReleasesLoading />
 * ```
 */
export default function ReleasesLoading(): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	return (
		<m.div
			data-releases-loading
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.24, ease: "easeOut" }}
			initial={{ opacity: 0, y: reduce ? 0 : 8 }}
			className="flex flex-col items-center gap-4 overflow-clip px-3 pt-16 pb-8 text-center"
		>
			{/* His cabinet is on the right, so he sits a little to the left of the middle. */}
			<Kaeru scene="seeking" className="-ml-14" />
			<p role="status" className="text-[14px] font-medium text-foreground/85">
				{t("series.releases.asking")}
			</p>
		</m.div>
	);
}
