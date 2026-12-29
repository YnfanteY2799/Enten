import type { ReactNode } from "react";

import { cn } from "@/utils/functions/helpers.ts";
import { Fragment } from "react";

type NamePathProps = { path: string; className?: string };

/**
 * A path below the library folder: the folders are quiet and the name of the file stands out. It breaks after a folder first.
 *
 * @example
 * ```tsx
 * <NamePath path="Frieren/Season 01/Frieren - S01E05.mkv" />
 * ```
 */
export default function NamePath({ path, className }: NamePathProps): ReactNode {
	// Constants
	const parts = path.split("/");
	const name = parts.pop();

	return (
		<span className={cn("font-mono text-[12px] leading-relaxed wrap-anywhere text-muted-foreground", className)}>
			{parts.map((folder, at) => (
				// Two folders of one path can have the same name.
				// biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells them apart
				<Fragment key={at}>
					{folder}
					<span className="px-1 text-foreground/35">/</span>
					<wbr />
				</Fragment>
			))}
			<span className="text-foreground">{name}</span>
		</span>
	);
}
