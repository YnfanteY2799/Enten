import { cn } from "@/utils/functions/helpers.ts";

import type { Icon, IconWeight } from "@phosphor-icons/react";
import type { ReactNode } from "react";

/** Over a picture the ring is white, whatever the theme. */
export const RING = "outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black";

/** A small button with words, in a panel. */
export const PILL = `${RING} h-8 shrink-0 rounded-full border border-white/20 px-3 text-[12.5px] font-medium hover:bg-white/10`;

type RoundButtonProps = {
	icon: Icon;
	/** Its name, with its key when it has one. */
	label: string;
	onClick: () => void;
	/** Leave it out for a button that is neither on nor off. */
	pressed?: boolean;
	disabled?: boolean;
	/** Of the lines of the icon. */
	weight?: IconWeight;
	className?: string;
};

/**
 * A round button over the video.
 *
 * @example
 * ```tsx
 * <RoundButton icon={SkipForwardIcon} label="Next episode (N)" onClick={next} />
 * ```
 */
export default function RoundButton({ icon: Glyph, label, onClick, pressed, disabled, weight, className }: RoundButtonProps): ReactNode {
	return (
		<button
			type="button"
			title={label}
			onClick={onClick}
			aria-label={label}
			disabled={disabled}
			aria-pressed={pressed}
			className={cn(
				RING,
				"grid size-10 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-40 disabled:hover:bg-transparent",
				pressed && "bg-white/20",
				className,
			)}
		>
			<Glyph aria-hidden weight={weight} className="size-5" />
		</button>
	);
}
