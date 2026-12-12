import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type SetupProgressProps = { step: number; count: number; label: string };

/**
 * Segmented step rail — visual only; step changes come from Back / Continue.
 */
export default function SetupProgress({ step, count, label }: SetupProgressProps): ReactNode {
	return (
		<fieldset aria-label={label} className="m-0 flex gap-1.5 border-0 p-0">
			{[...Array(count).keys()].map((segment) => (
				<span key={segment} aria-hidden className={cn("h-1 flex-1 rounded-full", segment <= step ? "bg-primary" : "bg-muted-foreground/25")} />
			))}
		</fieldset>
	);
}
