import { useState, type PointerEvent, type ReactNode } from "react";
import { DotsSixVerticalIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

type PreviewHandlesProps = {
	name: string;
	/** It is the one being set up. */
	lit: boolean;
	/** It is not on Home. */
	hidden: boolean;
	scale: number;
	/** How far the frame stands off. */
	off: number;
	onGrab: (event: PointerEvent) => void;
	onPick: () => void;
	/** One place earlier or later, from the keyboard. */
	onStep: (direction: -1 | 1) => void;
};

/**
 * What a section in the live preview is picked and moved by: its frame, and the grip of the lit one.
 *
 * @example
 * ```tsx
 * <PreviewHandles lit name={name} hidden={false} scale={0.6} off={20} onGrab={grab} onPick={pick} onStep={step} />
 * ```
 */
export default function PreviewHandles({ name, lit, hidden, scale, off, onGrab, onPick, onStep }: PreviewHandlesProps): ReactNode {
	// State
	const [near, setNear] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const drag = t("home.preview.drag", { name });

	return (
		<>
			{/* The same button once it is lit, so the keyboard keeps its place. It lets the pointer through to the cards then. */}
			<button
				type="button"
				aria-current={lit}
				title={lit ? undefined : t("home.edit.settings", { name })}
				aria-label={t("home.edit.settings", { name })}
				onClick={onPick}
				// A finger scrolls the window; it drags by the grip.
				onPointerDown={(event): void => {
					if (event.pointerType !== "touch") onGrab(event);
				}}
				style={{ outlineWidth: 2 / scale, inset: -off, borderRadius: 18 + off }}
				className={cn(
					"absolute outline-transparent transition-[outline-color] duration-300",
					hidden ? "outline-dashed" : "outline-solid",
					lit ? "pointer-events-none" : "cursor-grab hover:outline-foreground/25 focus-visible:outline-ring active:cursor-grabbing",
					lit && (near ? "outline-primary" : "outline-primary/75"),
				)}
			/>
			{lit && (
				<button
					type="button"
					title={drag}
					aria-label={drag}
					onPointerDown={onGrab}
					onPointerEnter={(): void => setNear(true)}
					onPointerLeave={(): void => setNear(false)}
					onKeyDown={(event): void => {
						const back = event.key === "ArrowUp" || event.key === "ArrowLeft";
						if (!back && event.key !== "ArrowDown" && event.key !== "ArrowRight") return;
						event.preventDefault();
						onStep(back ? -1 : 1);
					}}
					style={{ transform: `translate(-50%, -50%) scale(${1 / scale})`, left: -off }}
					// Over the gap: beside others, that one lies along the same edge.
					className="absolute top-1/2 z-31 grid h-10 w-6 cursor-grab touch-none place-items-center rounded-full border border-primary/60 bg-card text-primary shadow-[0_8px_20px_-10px_rgb(0_0_0/0.7)] outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid active:cursor-grabbing"
				>
					<DotsSixVerticalIcon aria-hidden weight="bold" className="size-4" />
				</button>
			)}
		</>
	);
}
