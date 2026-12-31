import { Link } from "react-router";
import { LIBRARY_KEY, cleanupOptions, cleanupTold, libraryUnsortedOptions } from "@/api/Library/index.ts";
import { BroomIcon, StackIcon } from "@phosphor-icons/react";
import { formatSizeBytes, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { NOTICE_LINE, NOTICE_PRESS } from "../utils/notices.ts";
import { UNSORTED_PATH } from "../utils/unsorted.ts";
import OfflineLine from "./OfflineLine.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LibraryNoticesProps = {
	mode: Mode;
	/** The folder could not be reached. */
	offline: boolean;
	/** It says how many files need a series. Not when the hero does already. */
	sorts: boolean;
	/** Opens *Cleanup rules*, with what went. */
	onCleaned: () => void;
};

/**
 * What the last scan has to say: a folder that could not be reached, and with nothing in the library yet, files that need a series; and once a
 * week what the cleanup rules took. Nothing most of the time. What needs a look is in the hero (`CarePill`).
 *
 * @example
 * ```tsx
 * <LibraryNotices mode="anime" offline={false} sorts onCleaned={openRules} />
 * ```
 */
export default function LibraryNotices({ mode, offline, sorts, onCleaned }: LibraryNoticesProps): ReactNode {
	// Hooks
	const t = useT();
	const { data: unsorted } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });
	const client = useQueryClient();
	const { data: cleanup } = useQuery({ ...cleanupOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const count = unsorted?.length ?? 0;
	const note = cleanup?.note;

	// Functions
	function told(): void {
		void cleanupTold(mode)
			.catch(() => null)
			.then(() => client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode, "cleanup"] }));
	}

	return (
		<>
			{offline && <OfflineLine mode={mode} />}
			{note && (
				<div data-cleanup-note className={NOTICE_LINE}>
					<BroomIcon aria-hidden weight="duotone" className="size-5 text-primary" />
					<p className="min-w-0 flex-1 tabular-nums">{t("library.cleanup.note", { count: note.files, size: formatSizeBytes(note.bytes) })}</p>
					<button
						type="button"
						onClick={(): void => {
							onCleaned();
							told();
						}}
						className={NOTICE_PRESS}
					>
						{t("library.cleanup.note.see")}
					</button>
					<button type="button" onClick={told} className={NOTICE_PRESS}>
						{t("library.cleanup.note.ok")}
					</button>
				</div>
			)}
			{sorts && count > 0 && (
				<div data-unsorted-line className={NOTICE_LINE}>
					<StackIcon aria-hidden weight="duotone" className="size-5 text-primary" />
					<p className="min-w-0 flex-1">{t("library.unsorted.line", { count })}</p>
					<Link to={UNSORTED_PATH} className={cn(NOTICE_PRESS, "inline-flex items-center")}>
						{t("library.unsorted.pick")}
					</Link>
				</div>
			)}
		</>
	);
}
