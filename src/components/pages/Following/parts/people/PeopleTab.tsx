import PersonRows from "./PersonRows.tsx";
import GroupRows from "./GroupRows.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * *Groups and people*: who makes the releases, and who makes the series (F25, F149).
 *
 * @example
 * ```tsx
 * <PeopleTab mode="anime" now={now} />
 * ```
 */
export default function PeopleTab({ mode, now }: { mode: Mode; now: number }): ReactNode {
	return (
		<div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-2">
			<GroupRows mode={mode} now={now} />
			<PersonRows mode={mode} />
		</div>
	);
}
