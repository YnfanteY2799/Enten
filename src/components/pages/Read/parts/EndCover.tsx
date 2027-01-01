import type { ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

/**
 * The card of what comes next, over the pages or the text. The place under it stays: whoever only looks what comes next has not read this one.
 *
 * Trap: what is under it still answers the keys, so its reader has to leave them out while this is shown.
 *
 * @example
 * ```tsx
 * <EndCover onClose={(): void => setEnded(false)}>{card}</EndCover>
 * ```
 */
export default function EndCover({ children, onClose }: { children: ReactNode; onClose: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div data-read-cover className="absolute inset-0 overflow-auto">
			<div className="relative isolate grid min-h-full place-items-center p-6">
				{/* All the room beside the card puts it away. Tab passes it by: Esc does the same. */}
				<button
					type="button"
					tabIndex={-1}
					onClick={onClose}
					aria-label={t("reader.end.close")}
					className="absolute inset-0 -z-1 cursor-[inherit] outline-none"
				/>
				{children}
			</div>
		</div>
	);
}
