import { useT } from "@/utils/i18n/IntlProvider.tsx";
import Key from "@/components/ui/Key.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The keys of the shelf, said once under it. Hidden on narrow windows and touch screens, where a keyboard is less likely.
 *
 * @example
 * ```tsx
 * <ShelfKeys mode="anime" selecting={false} />
 * ```
 */
export default function ShelfKeys({ mode, selecting }: { mode: Mode; selecting: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p data-shelf-keys className="mt-8 hidden flex-wrap items-center gap-1.5 text-[12px] text-muted-foreground md:flex [@media(hover:none)]:hidden">
			<Key>←</Key>
			<Key>→</Key>
			<Key>↑</Key>
			<Key>↓</Key>
			<span className="mr-2">{t("library.keys.move")}</span>
			{selecting ? (
				<>
					<Key>{t("library.keys.space")}</Key>
					<span>{t("library.keys.pick")}</span>
				</>
			) : (
				<>
					<Key>↵</Key>
					<span className="mr-2">{t("library.keys.open")}</span>
					<Key>P</Key>
					<span className="mr-2">{t("library.keys.goOn", { mode })}</span>
					<Key>{t("library.keys.space")}</Key>
					<span className="mr-2">{t("library.keys.look")}</span>
					<Key>E</Key>
					<span>{t("library.keys.edit")}</span>
				</>
			)}
		</p>
	);
}
