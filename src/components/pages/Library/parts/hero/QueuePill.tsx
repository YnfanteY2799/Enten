import useQueue from "@/components/session/utils/useQueue.ts";
import { QueueIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { longText } from "../../utils/words.ts";
import { minutesOf } from "../../utils/queue.ts";
import { NOTE_PILL } from "./classes.ts";

import type { ReactNode } from "react";

/**
 * How much is in the play queue, as the way to it. Nothing while it is empty.
 *
 * @example
 * ```tsx
 * <QueuePill onOpen={openQueue} />
 * ```
 */
export default function QueuePill({ onOpen }: { onOpen: () => void }): ReactNode {
	// Hooks
	const t = useT();
	const { queue } = useQueue();

	if (queue.length === 0) return null;

	// Constants
	const minutes = minutesOf(queue);

	return (
		<button type="button" data-queue-line onClick={onOpen} className={NOTE_PILL}>
			<QueueIcon aria-hidden weight="bold" className="size-4 text-primary" />
			{t("queue.line", { count: queue.length })}
			{minutes > 0 && ` · ${longText(minutes, t)}`}
		</button>
	);
}
