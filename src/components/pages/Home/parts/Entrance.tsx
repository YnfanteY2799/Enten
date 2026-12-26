import { ITEM, paceOf, type EntranceKind } from "../utils/entrance.ts";
import { createContext, use, useRef, type ReactNode } from "react";
import { m, useInView, type HTMLMotionProps } from "motion/react";

const Kind = createContext<EntranceKind>("none");

/**
 * Lets a section's items in one by one, the first time any of it is in sight. Its items are `Arrive`, however deep they are. One that arrives
 * later (a refresh) comes in by itself.
 *
 * Give it a `key` that changes with the look and the kind, and another one comes in as new.
 *
 * Trap: not `whileInView`. Items that mount after it ran never hear of it, and stay hidden.
 *
 * @example
 * ```tsx
 * <Entrance key={`${layout} ${kind}`} kind={kind}><ul>{items.map((item) => <Arrive key={item.id}>…</Arrive>)}</ul></Entrance>
 * ```
 */
export default function Entrance({ kind, children }: { kind: EntranceKind; children: ReactNode }): ReactNode {
	// Refs
	const hostRef = useRef<HTMLDivElement>(null);

	// Hooks
	const seen = useInView(hostRef, { once: true });

	// Constants
	const still = kind === "none";

	return (
		<Kind value={kind}>
			<m.div ref={hostRef} variants={paceOf(kind)} initial={still ? false : "hidden"} animate={still || seen ? "shown" : "hidden"} className="min-w-0">
				{children}
			</m.div>
		</Kind>
	);
}

/**
 * An `<li>` that comes in the way its section does. Outside an `Entrance` it is only an `<li>`.
 *
 * @example
 * ```tsx
 * <Arrive key={itemKey(item)} className="min-w-0">{card}</Arrive>
 * ```
 */
export function Arrive(props: Omit<HTMLMotionProps<"li">, "variants" | "initial" | "animate">): ReactNode {
	return <m.li {...props} variants={ITEM[use(Kind)]} />;
}
