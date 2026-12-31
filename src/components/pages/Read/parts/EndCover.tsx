import type { ReactNode } from "react";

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
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: a click beside the card only puts it away, and so does Esc.
		// biome-ignore lint/a11y/useKeyWithClickEvents: Esc and the arrows do it, too.
		<div
			data-read-cover
			onClick={({ target, currentTarget }): void => {
				if (target === currentTarget) onClose();
			}}
			className="absolute inset-0 grid place-items-center overflow-auto p-6"
		>
			{children}
		</div>
	);
}
