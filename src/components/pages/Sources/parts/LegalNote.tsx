import { WarningIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * The responsibility note: Enten ships no sources and endorses none.
 *
 * Trap: the wording is a legal statement, so keep it identical wherever it appears (Sources, Setup, the Add dialog footer).
 * ponytail: lives under Sources until Setup needs it too; then move it to a shared place.
 *
 * @example
 * ```tsx
 * <LegalNote className="mt-6" />
 * ```
 */
export default function LegalNote({ className }: { className?: string }): ReactNode {
	return (
		<div className={cn("flex gap-3 rounded-2xl border border-border/80 bg-card/50 p-4 text-[12.5px] leading-relaxed text-muted-foreground", className)}>
			<WarningIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-foreground/60" />
			<p>
				<span className="font-semibold text-foreground/85">You are responsible for the sources you add.</span> Enten ships with none, hosts nothing and
				doesn&apos;t endorse any index or repository. Only add sources you trust and that are legal where you live.
			</p>
		</div>
	);
}
