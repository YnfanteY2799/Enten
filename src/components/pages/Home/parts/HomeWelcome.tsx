import Kaeru from "@/components/ui/kaeru/Kaeru.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { HomeBlockItem } from "@/api/Home/index.ts";
import type { ReactNode } from "react";

/**
 * Kaeru hops in beside Continue after a few days away and says where you stopped.
 *
 * Trap: it never says how long you were gone. It is a welcome, not a reminder.
 *
 * @example
 * ```tsx
 * <HomeWelcome last={items[0]} />
 * ```
 */
export default function HomeWelcome({ last }: { last: HomeBlockItem | undefined }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-home-welcome className="flex items-end gap-x-16 gap-y-10 pr-1 max-sm:flex-wrap xl:max-w-80 xl:shrink-0">
			<div className="min-w-0 pb-1">
				<p className="font-heading text-[17px] font-bold">{t("home.welcome.title")}</p>
				{last?.unit && (
					<p className="mt-0.5 line-clamp-3 text-[13.5px] text-pretty text-muted-foreground">
						{t("home.welcome.stopped", { kind: last.unit.kind, number: last.unit.number, title: last.title })}
					</p>
				)}
			</div>
			<Kaeru arriving from="right" className="shrink-0" />
		</div>
	);
}
