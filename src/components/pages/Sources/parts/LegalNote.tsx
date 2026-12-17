import { WarningIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type LegalNoteProps = {
	className?: string;
	/** `card` is the bordered callout; `plain` is a quieter line for dense dialogs. */
	tone?: "card" | "plain";
};

/**
 * The responsibility note: Enten ships no sources and endorses none.
 *
 * Trap: wording must stay identical everywhere (Sources, Setup, Add dialog).
 *
 * @example
 * ```tsx
 * <LegalNote />
 * <LegalNote tone="plain" />
 * ```
 */
export default function LegalNote({ className, tone = "card" }: LegalNoteProps): ReactNode {
	// Hooks
	const t = useT();

	if (tone === "plain") {
		return (
			<p className={cn("flex gap-2 text-[12px] leading-relaxed text-muted-foreground", className)}>
				<WarningIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 opacity-70" />
				<span>
					<span className="font-medium text-foreground/80">{t("sources.legal.lead")}</span> {t("sources.legal.body")}
				</span>
			</p>
		);
	}

	return (
		<div className={cn("flex gap-3 rounded-2xl border border-border/80 bg-card/50 p-4 text-[12.5px] leading-relaxed text-muted-foreground", className)}>
			<WarningIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-foreground/60" />
			<p>
				<span className="font-semibold text-foreground/85">{t("sources.legal.lead")}</span> {t("sources.legal.body")}
			</p>
		</div>
	);
}
