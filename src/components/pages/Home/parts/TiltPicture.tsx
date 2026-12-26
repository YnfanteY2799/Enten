import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { Tilt } from "../utils/useTilt.ts";
import type { ReactNode } from "react";

/**
 * The picture of a *Tilt* card: it leans with `useTilt`, whose `on` belongs to the card around it (`group/card`).
 *
 * @example
 * ```tsx
 * const tilt = useTilt();
 * return <Link {...tilt.on} className="group/card"><TiltPicture tilt={tilt}><Cover item={item} /></TiltPicture></Link>;
 * ```
 */
export default function TiltPicture({ tilt, className, children }: { tilt: Tilt; className?: string; children: ReactNode }): ReactNode {
	return (
		<m.span
			style={tilt.lean}
			className={cn("relative block overflow-hidden rounded-(--pic,18px) shadow-[0_18px_34px_-18px_rgb(0_0_0/0.65)] ring-1 ring-foreground/10", className)}
		>
			{children}
			<m.span
				aria-hidden
				style={tilt.light}
				className="pointer-events-none absolute -inset-1/2 bg-[radial-gradient(circle,rgb(255_255_255/0.42),transparent_42%)] opacity-0 transition-opacity duration-300 group-hover/card:opacity-100 motion-reduce:hidden"
			/>
		</m.span>
	);
}
