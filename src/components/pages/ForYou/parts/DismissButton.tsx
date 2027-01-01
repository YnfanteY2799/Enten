import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { XIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

type DismissButtonProps = { title: string; onDismiss: () => void; className?: string };

/** The card beside the one that goes, so the keyboard does not start over at the top of the page. */
function focusNext(button: HTMLElement): void {
	const item = button.closest("li");
	const near = item?.nextElementSibling ?? item?.previousElementSibling;
	near?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
}

/**
 * *Not interested* on a card. Goes in an `li`.
 *
 * @example
 * ```tsx
 * <DismissButton title={series.title} onDismiss={(): void => dismiss(pick)} className="size-8" />
 * ```
 */
export default function DismissButton({ title, onDismiss, className }: DismissButtonProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			data-dismiss
			title={t("foryou.dismiss")}
			aria-label={`${t("foryou.dismiss")}: ${title}`}
			onClick={(event): void => {
				focusNext(event.currentTarget);
				onDismiss();
			}}
			className={cn(FOCUS_RING, "inline-flex shrink-0 items-center justify-center rounded-full", className)}
		>
			<XIcon aria-hidden weight="bold" className="size-3.5" />
		</button>
	);
}

/** In a row, beside its words. */
export const QUIET = "size-8 text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground";
