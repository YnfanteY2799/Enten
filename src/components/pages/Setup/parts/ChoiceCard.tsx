import { cn } from "@/utils/functions/helpers.ts";
import PickedCheck from "./PickedCheck.tsx";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type ChoiceCardProps = {
	/** The radio group. */
	name: string;
	/** The large character behind the text. */
	mark: string;
	body: string;
	icon: Icon;
	title: string;
	value: string;
	selected: boolean;
	size: keyof typeof SIZES;
	/** It cannot be picked. The body says why. */
	disabled?: boolean;
	onPick: () => void;
};

/** The text sizes go before the line heights in `cn`: a size that comes after one takes it away. */
const SIZES = {
	sm: {
		card: "min-h-32 p-3.5",
		mark: "text-[3.75rem]",
		check: "top-2.5 right-2.5",
		disc: "size-8",
		icon: 16,
		text: "pt-4",
		title: "text-[13.5px] font-semibold",
		body: "mt-1.5 text-[12px]",
	},
	lg: {
		card: "min-h-36 p-4",
		mark: "text-[4.5rem]",
		check: "top-3 right-3",
		disc: "size-9",
		icon: 18,
		text: "pt-5",
		title: "font-heading text-[18px] font-bold tracking-[-0.02em]",
		body: "mt-2 text-[12.5px]",
	},
} as const;

/**
 * One radio card of a Setup step: an icon, a title and a line about it.
 *
 * @example
 * ```tsx
 * <ChoiceCard size="lg" name="setup-lock-method" value="pin" mark="鍵" icon={LockKeyIcon} title="PIN" body="Four digits." selected={pin} onPick={pickPin} />
 * ```
 */
export default function ChoiceCard({ name, mark, body, icon: CardIcon, title, value, selected, size, disabled = false, onPick }: ChoiceCardProps): ReactNode {
	// Constants
	const look = SIZES[size];

	return (
		<label
			className={cn(
				"relative flex flex-col items-start overflow-hidden rounded-2xl border text-left",
				"transition-colors duration-200 ease-out",
				"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
				look.card,
				disabled ? "cursor-not-allowed" : "cursor-pointer",
				selected
					? "border-primary/40 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
					: cn("border-border/70 bg-foreground/2.5", !disabled && "hover:border-border hover:bg-foreground/4"),
			)}
		>
			<input type="radio" checked={selected} disabled={disabled} className="sr-only" value={value} name={name} onChange={onPick} />
			<span
				aria-hidden
				className={cn(look.mark, "pointer-events-none absolute -right-1 -bottom-3 font-heading leading-none font-bold text-foreground/6 select-none")}
			>
				{mark}
			</span>
			<PickedCheck picked={selected} className={cn("absolute z-10 size-5", look.check)} />
			<span
				className={cn(
					"relative flex items-center justify-center rounded-full",
					look.disc,
					selected ? "bg-primary text-primary-foreground" : "bg-foreground/7 text-muted-foreground",
				)}
			>
				<CardIcon size={look.icon} weight={selected ? "fill" : "duotone"} aria-hidden />
			</span>
			<span className={cn("relative mt-auto", look.text, disabled && "text-muted-foreground")}>
				<span className={cn(look.title, "block leading-none")}>{title}</span>
				<span className={cn(look.body, "block leading-snug text-pretty text-muted-foreground")}>{body}</span>
			</span>
		</label>
	);
}
