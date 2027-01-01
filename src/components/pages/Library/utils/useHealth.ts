import { filesBin, healthCheck, healthFine, healthOptions, LIBRARY_KEY, libraryListOptions, type HealthFile } from "@/api/Library/index.ts";
import { formatSizeBytes, ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { healthBySeries, type HealthSeries } from "./health.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState } from "react";

import type { Health } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

const ERRORS: ReadonlySet<string> = new Set(["folder_offline", "trash_failed"]);

type UseHealth = {
	health: Health | null;
	groups: ReadonlyArray<HealthSeries>;
	/** How many the user called fine. */
	fine: number;
	/** Those are listed, and not the others. */
	showsFine: boolean;
	setShowsFine: (on: boolean) => void;
	marked: ReadonlySet<number>;
	mark: (files: ReadonlyArray<HealthFile>, on: boolean) => void;
	busy: boolean;
	said: string | null;
	problem: string | null;
	bin: () => Promise<void>;
	callFine: () => Promise<void>;
	checkAgain: () => Promise<void>;
};

/**
 * What the check of the files found (D-93), and what can be done about it. Nothing is marked to begin with.
 *
 * @example
 * ```ts
 * const { groups, marked, mark, bin } = useHealth("anime");
 * ```
 */
export default function useHealth(mode: Mode): UseHealth {
	// State
	const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
	const [showsFine, setShowsFine] = useState<boolean>(false);
	const [busy, setBusy] = useState<boolean>(false);
	const [said, setSaid] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data: items } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });
	const { data } = useQuery({ ...healthOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const fine = useMemo(() => (data?.files ?? []).filter((one) => one.fine).length, [data]);
	const groups = useMemo(
		() =>
			healthBySeries(
				(data?.files ?? []).filter((one) => one.fine === (showsFine && fine > 0)),
				items ?? [],
			),
		[data, items, showsFine, fine],
	);

	// Constants
	const shown = new Set(groups.flatMap(({ files }) => files.map(({ file }) => file.id)));
	const picked = [...marked].filter((id) => shown.has(id));

	// Functions
	function mark(files: ReadonlyArray<HealthFile>, on: boolean): void {
		setMarked((prev) => {
			const next = new Set(prev);
			for (const { file } of files)
				if (on) next.add(file.id);
				else next.delete(file.id);
			return next;
		});
	}

	async function run(work: () => Promise<string | null>): Promise<void> {
		setBusy(true);
		setSaid(null);
		setProblem(null);
		try {
			setSaid(await work());
			setMarked(new Set());
		} catch (cause) {
			setProblem(ERRORS.has(ipcCode(cause) ?? "") ? t(`library.health.error.${ipcCode(cause) ?? ""}`) : ipcMessage(cause, t("undo.failed")));
		}
		try {
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		} finally {
			setBusy(false);
		}
	}

	return {
		health: data ?? null,
		groups,
		fine,
		showsFine: showsFine && fine > 0,
		setShowsFine,
		marked: new Set(picked),
		mark,
		busy,
		said,
		problem,
		bin: () =>
			run(async () => {
				const { removed, freed } = await filesBin(picked);
				return t("library.health.binned", { count: removed, size: formatSizeBytes(freed) });
			}),
		callFine: () =>
			run(async () => {
				await healthFine(picked, !showsFine);
				return null;
			}),
		checkAgain: () =>
			run(async () => {
				await healthCheck(mode);
				return null;
			}),
	};
}
