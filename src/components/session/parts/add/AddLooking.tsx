import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Kaeru from "@/components/ui/kaeru/Kaeru.tsx";
import { m, useReducedMotion } from "motion/react";

import { useState, type ReactNode } from "react";

/** A drop that is known by now is there before this matters. */
const WORTH_COUNTING = 1;

/**
 * While a drop is looked at: Kaeru sorts a heap into two boxes. AniList takes one question every two seconds, so it counts.
 *
 * @example
 * ```tsx
 * <AddLooking />
 * ```
 */
export default function AddLooking(): ReactNode {
	// State
	const [far, setFar] = useState<{ done: number; total: number } | null>(null);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	useTauriEvent<{ done: number; total: number }>("enten:add-look", setFar);

	return (
		<m.div
			data-add-looking
			animate={{ opacity: 1, y: 0 }}
			initial={{ opacity: 0, y: reduce ? 0 : 8 }}
			transition={{ duration: 0.24, ease: "easeOut" }}
			className="flex flex-col items-center gap-4 overflow-clip px-3 pt-16 pb-8 text-center"
		>
			<Kaeru scene="sorting" />
			<p role="status" className="text-[14px] font-medium text-foreground/85">
				{t("library.add.looking")}
			</p>
			<p className="-mt-2.5 min-h-5 text-[13px] text-pretty text-muted-foreground tabular-nums">
				{far && far.total > WORTH_COUNTING && t("library.add.far", far)}
			</p>
		</m.div>
	);
}
