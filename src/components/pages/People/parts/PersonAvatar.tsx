import { cn } from "@/utils/functions/helpers.ts";

import type { Person } from "@/api/People/index.ts";
import type { ReactNode } from "react";

type PersonAvatarProps = {
	person: Pick<Person, "kind" | "name">;
	/** Sets width, height and font size: `size-13 text-[19px]`. */
	className?: string;
};

function initials({ kind, name }: PersonAvatarProps["person"]): string {
	if (kind === "studio") return Array.from(name).slice(0, 2).join("").toUpperCase();
	return name
		.split(/\s+/)
		.slice(0, 2)
		.map((word) => Array.from(word)[0] ?? "")
		.join("")
		.toUpperCase();
}

/** The same name always has the same colour. */
function hueOf(name: string): number {
	let hash = 0;
	for (const sign of name) hash = (hash * 31 + (sign.codePointAt(0) ?? 0)) % 360;
	return hash;
}

/**
 * Someone's initials on their own colour: a square for a studio, a circle for a person, with a silhouette behind a character or a voice.
 * Never a portrait (AGENTS rule 10).
 *
 * Trap: decorative. The name stands beside it.
 *
 * @example
 * ```tsx
 * <PersonAvatar person={person} className="size-13 text-[19px]" />
 * ```
 */
export default function PersonAvatar({ person, className }: PersonAvatarProps): ReactNode {
	// Constants
	const { kind, name } = person;
	const hue = hueOf(name);

	return (
		<span
			aria-hidden
			style={{ backgroundImage: `linear-gradient(150deg, oklch(0.55 0.1 ${String(hue)}), oklch(0.32 0.07 ${String(hue)}))` }}
			className={cn(
				"relative grid shrink-0 place-items-center overflow-hidden font-heading font-bold text-white select-none",
				kind === "studio" ? "rounded-[28%]" : "rounded-full",
				className,
			)}
		>
			{(kind === "character" || kind === "va") && (
				<svg viewBox="0 0 84 84" aria-hidden="true" className="absolute inset-0 size-full opacity-30">
					<circle cx="42" cy="34" r="15" fill="black" />
					<path d="M12 84c2-20 14-30 30-30s28 10 30 30z" fill="black" />
				</svg>
			)}
			<span className="relative leading-none">{initials(person)}</span>
		</span>
	);
}
