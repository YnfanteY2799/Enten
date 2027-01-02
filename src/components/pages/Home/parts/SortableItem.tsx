import { DotsSixVerticalIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useDragControls } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { Reorder } from "motion/react-m";

import type { ReactNode } from "react";

type SortableItemProps = {
	id: string;
	/** Names it for the handle. */
	name: string;
	onDragEnd: () => void;
	onDragStart: () => void;
	className?: string;
	/** Gets the drag handle to place. */
	children: (handle: ReactNode) => ReactNode;
};

/**
 * One section in a list you can reorder: drag its handle, or focus it and press Space, the arrow keys, then Space again. Goes in a
 * `Reorder.Group` fed by `useDropOrder`.
 *
 * @example
 * ```tsx
 * <SortableItem id={id} name="Continue" onDragStart={(): void => order.onDragStart(id)} onDragEnd={order.onDragEnd}>{(handle) => <div>{handle}</div>}</SortableItem>
 * ```
 */
export default function SortableItem({ id, name, onDragEnd, onDragStart, className, children }: SortableItemProps): ReactNode {
	// Hooks
	const t = useT();
	const controls = useDragControls();

	return (
		<Reorder.Item
			as="li"
			value={id}
			dragListener={false}
			dragControls={controls}
			onDragEnd={onDragEnd}
			onDragStart={onDragStart}
			whileDrag={{ zIndex: 20, boxShadow: "0 18px 40px -18px rgba(0,0,0,0.5)" }}
			className={cn(
				"relative list-none outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid",
				className,
			)}
		>
			{children(
				<button
					type="button"
					tabIndex={-1}
					title={t("home.edit.drag", { name })}
					aria-label={t("home.edit.drag", { name })}
					onPointerDown={(event): void => controls.start(event)}
					className="grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-foreground/45 hover:text-foreground active:cursor-grabbing"
				>
					<DotsSixVerticalIcon aria-hidden weight="bold" className="size-4.5" />
				</button>,
			)}
		</Reorder.Item>
	);
}
