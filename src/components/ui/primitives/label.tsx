import { cn } from "@/utils/functions/helpers";

import type { ComponentProps, ReactNode } from "react";

/**
 * Field label. Disabled opacity follows `peer-disabled` and `group-data-[disabled=true]`.
 *
 * @example
 * ```tsx
 * <Label htmlFor="email">Email</Label>
 * ```
 */
export default function Label({ className, htmlFor, children, ...rest }: ComponentProps<"label">): ReactNode {
	return (
		<label
			data-slot="label"
			htmlFor={htmlFor}
			className={cn(
				"flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
				className,
			)}
			{...rest}
		>
			{children}
		</label>
	);
}
