import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { LibraryDesign } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LibraryHeaderProps = {
	mode: Mode;
	design: LibraryDesign;
	/** `null` until the library is read: a zero would be a lie. */
	items: ReadonlyArray<LibraryItem> | null;
	scanning: boolean;
	onScan: () => void;
};

/**
 * Page title row: how many series, and what is waiting (*New*) or how much room they take (the older two), then *Scan now*.
 *
 * @example
 * ```tsx
 * <LibraryHeader mode="anime" design="flow" items={items} scanning={false} onScan={scan} />
 * ```
 */
export default function LibraryHeader({ mode, design, items, scanning, onScan }: LibraryHeaderProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const eyebrow = items === null ? t("library.eyebrow.reading", { mode }) : summary(items);

	// Functions
	function summary(all: ReadonlyArray<LibraryItem>): string {
		const second =
			design === "flow"
				? t("library.eyebrow.waiting", { mode, count: all.reduce((sum, item) => sum + item.waiting, 0) })
				: t("library.eyebrow.size", { size: formatSizeBytes(all.reduce((sum, item) => sum + item.bytes, 0)) });
		return `${t("library.eyebrow.series", { count: all.length })} · ${second}`;
	}

	return (
		<PageHeader title={t("nav.library")} mark="書庫" eyebrow={eyebrow}>
			<Button size="lg" variant="ghost" disabled={scanning} onClick={onScan} className="h-10 shrink-0 rounded-full px-4 text-[13.5px]">
				<ArrowsClockwiseIcon weight="bold" className={cn(scanning && "motion-safe:animate-spin")} />
				{t(scanning ? "library.scan.busy" : "library.scan.now")}
			</Button>
		</PageHeader>
	);
}
