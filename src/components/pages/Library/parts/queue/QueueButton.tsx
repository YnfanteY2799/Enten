import { CheckIcon, QueueIcon } from "@phosphor-icons/react";
import useQueue from "@/components/session/utils/useQueue.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitName } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * Puts what comes next of a series in the play queue, or takes it out (D-93). Nothing when it is not on this computer, or is manga.
 *
 * @example
 * ```tsx
 * <QueueButton item={item} />
 * ```
 */
export default function QueueButton({ item, className }: { item: LibraryItem; className?: string }): ReactNode {
	// Hooks
	const t = useT();
	const { has, add, remove } = useQueue();

	// Constants
	const { next, mode, title } = item;
	if (mode !== "anime" || !next || next.fileId === null) return null;
	const inside = has(next.unitId);
	const unit = unitName(next, t);
	const name = next.of ? unit : `${title} ${unit}`;
	const label = t(inside ? "queue.remove.label" : "queue.add.label", { name });
	const Glyph = inside ? CheckIcon : QueueIcon;

	return (
		<button
			type="button"
			data-queue
			title={label}
			aria-label={label}
			aria-pressed={inside}
			onClick={(): void => (inside ? remove(next.unitId, name) : add([next.unitId], false, name))}
			className={cn(
				FOCUS_RING,
				"grid size-9 shrink-0 place-items-center rounded-full border border-border/70 transition-colors hover:bg-foreground/8",
				className,
			)}
		>
			<Glyph aria-hidden weight="bold" className={cn("size-4", inside && "text-primary")} />
		</button>
	);
}
