import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type ReadSidesProps = {
	/** Right to left: the next page is at the left. */
	rtl?: boolean;
	/** There is no page before this one. */
	first?: boolean;
	onSide: (side: "left" | "right") => void;
	/** How both of them look. */
	className: string;
};

/**
 * The buttons at both sides that turn the page. A narrow window has none: one taps the page there.
 *
 * @example
 * ```tsx
 * <ReadSides rtl first={index === 0} onSide={side} className="bg-black/60 hover:bg-black/80" />
 * ```
 */
export default function ReadSides({ rtl = false, first = false, onSide, className }: ReadSidesProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			<RoundButton
				icon={CaretLeftIcon}
				disabled={!rtl && first}
				onClick={(): void => onSide("left")}
				label={t(rtl ? "reader.next" : "reader.previous")}
				className={cn("pointer-events-auto absolute top-1/2 left-5 -translate-y-1/2 max-sm:hidden", className)}
			/>
			<RoundButton
				icon={CaretRightIcon}
				disabled={rtl && first}
				onClick={(): void => onSide("right")}
				label={t(rtl ? "reader.previous" : "reader.next")}
				className={cn("pointer-events-auto absolute top-1/2 right-20 -translate-y-1/2 max-sm:hidden", className)}
			/>
		</>
	);
}
