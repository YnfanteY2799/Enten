import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

type CommandPaletteDrawerHandleProps = { onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void };

/** Grab affordance. Drag starts here so the command list can still scroll. */
export default function CommandPaletteDrawerHandle({ onPointerDown }: CommandPaletteDrawerHandleProps): ReactNode {
	return (
		<div aria-hidden onPointerDown={onPointerDown} className="flex shrink-0 cursor-grab touch-none justify-center pt-3 pb-1 active:cursor-grabbing">
			<span className="h-1.5 w-11 rounded-full bg-muted-foreground/25" />
		</div>
	);
}
