import type { ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

/**
 * The click in the middle of the page, as a button for a screen reader: bars that are away are `inert`, so nothing in them can be found.
 * It is not seen and Tab passes it by, because Tab brings the bars back by itself.
 *
 * Trap: any focus in the reader shows the bars. Here it must not, or the click that comes with it would put them away again. And it stands beside
 * what scrolls and not in it, or its focus would scroll to the top.
 *
 * @example
 * ```tsx
 * <BarsButton onToggle={onMiddle} />
 * ```
 */
export default function BarsButton({ onToggle }: { onToggle: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button type="button" tabIndex={-1} onClick={onToggle} onFocus={(event): void => event.stopPropagation()} className="sr-only">
			{t("reader.bars.toggle")}
		</button>
	);
}
