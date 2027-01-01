import { ProhibitIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL } from "./classes.ts";

import type { ReactNode } from "react";

/**
 * *Not a series*: the files of a name go out of the list.
 *
 * @example
 * ```tsx
 * <LeaveButton name={name} busy={busy} onLeave={leave} />
 * ```
 */
export default function LeaveButton({ name, busy, onLeave }: { name: string; busy: boolean; onLeave: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			data-leave
			disabled={busy}
			onClick={onLeave}
			title={t("library.unsorted.left.hint")}
			aria-label={t("library.unsorted.leave.label", { name })}
			className={cn(PILL, "border border-border/70 font-medium hover:bg-foreground/6")}
		>
			<ProhibitIcon aria-hidden weight="bold" className="size-4" />
			{t("library.unsorted.leave")}
		</button>
	);
}
