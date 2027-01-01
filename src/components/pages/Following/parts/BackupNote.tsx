import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { PlugsIcon } from "@phosphor-icons/react";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";

import type { FollowRule } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * Says that the sources of a rule do not answer and which ones are asked meanwhile (F178). Show it only while `onBackup` is true.
 *
 * @example
 * ```tsx
 * {row.onBackup && <BackupNote mode="anime" rule={row.rule} />}
 * ```
 */
export default function BackupNote({ mode, rule }: { mode: Mode; rule: FollowRule }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const { data: installed = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const backups = new Set(rule.backupSourceIds);
	const names = installed.filter(({ id, enabled }) => enabled && backups.has(id)).map(({ name }) => name);
	if (names.length === 0) return null;

	return (
		<p data-rule-backup className="flex items-start gap-2 text-[13px] leading-snug text-pretty text-foreground/85">
			<PlugsIcon aria-hidden weight="bold" className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
			{t("rules.backup.now", { count: rule.sourceIds.length, names: intl.formatList(names, { type: "conjunction" }) })}
		</p>
	);
}
