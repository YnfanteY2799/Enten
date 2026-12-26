import { PlayIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * The round play sign in the middle of a picture. It shows under the pointer, with the focus, and always where there is no pointer to
 * hover with. While the player starts it turns.
 *
 * Trap: decorative. The button is the card (`data-play`), inside a `group/card`.
 *
 * @example
 * ```tsx
 * <div className="group/card relative"><button type="button" data-play /><PlayMark /></div>
 * ```
 */
export default function PlayMark({ busy = false, large = false }: { busy?: boolean; large?: boolean }): ReactNode {
	return (
		<span
			aria-hidden
			className={cn(
				"pointer-events-none absolute top-1/2 left-1/2 grid -translate-1/2 place-items-center rounded-full bg-white/92 text-black shadow-[0_10px_24px_-10px_rgb(0_0_0/0.7)] transition-opacity duration-200",
				"opacity-0 group-hover/card:opacity-100 group-has-[[data-play]:focus-visible]/card:opacity-100 pointer-coarse:opacity-100",
				large ? "size-16" : "size-12",
				busy && "opacity-100",
			)}
		>
			{busy ? (
				<SpinnerGapIcon weight="bold" className={cn("motion-safe:animate-spin", large ? "size-7" : "size-5")} />
			) : (
				<PlayIcon weight="fill" className={large ? "size-7" : "size-5"} />
			)}
		</span>
	);
}
