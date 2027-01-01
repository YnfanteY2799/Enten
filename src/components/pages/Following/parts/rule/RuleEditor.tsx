import { libraryListOptions } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { groupKey } from "../../utils/prefs.ts";
import useRule from "../../utils/useRule.ts";
import RuleDialog from "./RuleDialog.tsx";

import type { NextOut } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** The series whose rule is open. */
export type Edited = { seriesId: number; name: string; next: NextOut | null };

type RuleEditorProps = { mode: Mode; edited: Edited; open: boolean; onClose: () => void };

/**
 * The rule of one series, away from its page: on Following and on the Calendar.
 *
 * @example
 * ```tsx
 * {edited && <RuleEditor key={edited.seriesId} mode="anime" edited={edited} open={open} onClose={close} />}
 * ```
 */
export default function RuleEditor({ mode, edited, open, onClose }: RuleEditorProps): ReactNode {
	const { seriesId, name, next } = edited;

	// Hooks
	const follow = useRule(mode, seriesId, name);
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const groups = new Map(follow.log.flatMap(({ group }) => (group ? [[groupKey(group), group] as const] : [])));

	// Until both are known the form would open with the wrong rule in it.
	if (follow.rule === undefined || !library) return null;
	return (
		<RuleDialog
			mode={mode}
			open={open}
			name={name}
			next={next}
			missing={[]}
			follow={follow}
			onClose={onClose}
			seriesId={seriesId}
			onGetMissing={onClose}
			groups={[...groups.values()]}
			joins={!library.some((item) => item.seriesId === seriesId)}
		/>
	);
}
