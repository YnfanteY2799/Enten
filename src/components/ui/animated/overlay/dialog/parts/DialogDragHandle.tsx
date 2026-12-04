import { m, type useDragControls } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";

type DialogDragHandleProps = {
	dragControls: ReturnType<typeof useDragControls>;
	position: "top" | "bottom";
	reduceMotion: boolean;
	isDragging: boolean;
};

/** @internal Grab affordance for drawer drag-to-dismiss / snap gestures. Gesture-only — Escape dismisses. */
export default function DialogDragHandle({ isDragging, dragControls, position, reduceMotion }: DialogDragHandleProps): ReactNode {
	return (
		<div
			aria-hidden
			className={cn("flex shrink-0 cursor-grab touch-none justify-center active:cursor-grabbing", position === "top" ? "pt-3 pb-2" : "pt-2 pb-3")}
			onPointerDown={(event: ReactPointerEvent<HTMLDivElement>): void => {
				event.preventDefault();
				dragControls.start(event);
			}}
		>
			<m.div
				animate={reduceMotion ? undefined : { width: isDragging ? 56 : 44 }}
				className="h-1.5 rounded-full bg-muted-foreground/25"
				transition={{ duration: 0.12 }}
			/>
		</div>
	);
}
