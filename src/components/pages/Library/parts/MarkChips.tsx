import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/** What tells two releases apart first. */
const ORDER = ["dual", "dub", "2160p", "1080p", "720p", "sd", "hdr", "av1", "hevc", "10bit", "softsubs", "hardsubs"] as const;

type MarkChipsProps = {
	marks: ReadonlyArray<string>;
	/** How many there is room for. All of them without it. */
	most?: number;
	/** White on artwork. */
	onArt?: boolean;
	className?: string;
};

/**
 * Badges for what a file speaks and how it looks (D-93): *Dual audio*, *1080p*, *HEVC*.
 *
 * @example
 * ```tsx
 * <MarkChips marks={item.marks} most={3} />
 * ```
 */
export default function MarkChips({ marks, most = ORDER.length, onArt = false, className }: MarkChipsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const shown = ORDER.filter((mark) => marks.includes(mark));

	if (shown.length === 0) return null;

	return (
		<span title={shown.map((mark) => t(`library.mark.${mark}`)).join(" · ")} className={cn("flex min-w-0 flex-wrap gap-1", className)}>
			{shown.slice(0, most).map((mark) => (
				<span
					key={mark}
					data-mark={mark}
					className={cn(
						"inline-flex h-5 items-center rounded-[6px] px-1.5 text-[11.5px] leading-none font-semibold whitespace-nowrap tabular-nums",
						onArt ? "bg-black/55 text-white" : "bg-foreground/9 text-foreground/85",
					)}
				>
					{t(`library.mark.short.${mark}`)}
				</span>
			))}
		</span>
	);
}
