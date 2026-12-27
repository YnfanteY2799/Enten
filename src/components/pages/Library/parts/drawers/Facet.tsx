import { useId, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";

/** A named part of an open drawer. */
export default function Facet({ title, className, children }: { title: string; className?: string; children: ReactNode }): ReactNode {
	// Hooks
	const id = useId();

	return (
		<fieldset aria-labelledby={id} className={cn("m-0 min-w-0 border-0 p-0", className)}>
			<h3 id={id} className="mb-3 text-[13.5px] font-semibold text-muted-foreground">
				{title}
			</h3>
			{children}
		</fieldset>
	);
}
