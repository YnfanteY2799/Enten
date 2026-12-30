import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { personPath } from "../utils/words.ts";
import PersonAvatar from "./PersonAvatar.tsx";
import { Link } from "react-router";

import type { Person } from "@/api/People/index.ts";
import type { ReactNode } from "react";

type PersonTileProps = {
	person: Person;
	/** Under the name. */
	line: string;
	/** The one Tab lands on. */
	stop: boolean;
	onStop: () => void;
};

/**
 * Someone in a row that scrolls: initials, name and one line. Opens their profile. The row brings the arrow keys (`useShelfKeys`).
 *
 * @example
 * ```tsx
 * <PersonTile person={person} line="Director" stop={index === keys.stop} onStop={() => keys.onStop(index)} />
 * ```
 */
export default function PersonTile({ person, line, stop, onStop }: PersonTileProps): ReactNode {
	return (
		<Link
			data-shelf-link
			onFocus={onStop}
			tabIndex={stop ? 0 : -1}
			to={personPath(person.id)}
			className={cn(FOCUS_RING, "flex w-31 flex-col items-center gap-2 rounded-2xl p-2 text-center transition-colors hover:bg-foreground/5")}
		>
			<PersonAvatar person={person} className="size-18 text-[26px]" />
			<span className="w-full min-w-0">
				<span title={person.name} className="line-clamp-2 text-[13px] leading-snug font-semibold">
					{person.name}
				</span>
				<span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground">{line}</span>
			</span>
		</Link>
	);
}
