import { CheckCircleIcon, MinusCircleIcon, WarningCircleIcon, type Icon } from "@phosphor-icons/react";
import { safetyEventsOptions, type SafetyEvent } from "@/api/Safety/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/utils/functions/helpers.ts";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

type Verdict = "good" | "bad" | "unknown";
type Look = { key: string; verdict: Verdict; text: string };

const GLYPH: Record<Verdict, { icon: Icon; className: string }> = {
	good: { icon: CheckCircleIcon, className: "text-emerald-700 dark:text-emerald-400" },
	bad: { icon: WarningCircleIcon, className: "text-destructive" },
	unknown: { icon: MinusCircleIcon, className: "text-muted-foreground" },
};

const SCANNER: Readonly<Record<string, string>> = { defender: "Microsoft Defender", clamav: "ClamAV" };

/** What the last check looked at. Everything one check writes down has the same time. */
function looksOf(events: ReadonlyArray<SafetyEvent>, t: IntlState["t"]): Array<Look> {
	const after = events.filter(({ stage }) => stage === "type_check" || stage === "os_scan");
	const last = after.reduce((at, event) => Math.max(at, event.at), 0);
	const now = after.filter(({ at }) => at === last);
	const types = now.filter(({ stage }) => stage === "type_check");
	const unread = types.filter(({ reason }) => reason === "archive_unread");
	const inside = types.filter(({ scanner }) => scanner === "archive");
	const failed = (rows: ReadonlyArray<SafetyEvent>): boolean => rows.some(({ decision }) => decision === "fail");
	const scan = now.find(({ stage }) => stage === "os_scan");
	const first = types.filter(({ reason, scanner }) => scanner !== "archive" && reason !== "archive_unread");
	const looks: Array<Look> = [];
	if (types.length > 0) looks.push({ key: "bytes", verdict: failed(first) ? "bad" : "good", text: t("downloads.checked.bytes") });
	if (inside.length > 0) looks.push({ key: "inside", verdict: failed(inside) ? "bad" : "good", text: t("downloads.checked.inside") });
	if (unread.length > 0) {
		looks.push({ key: "unread", verdict: failed(unread) ? "bad" : "unknown", text: t("downloads.checked.unread", { count: unread.length }) });
	}
	if (scan) {
		const name = SCANNER[scan.scanner ?? ""];
		if (name === undefined || scan.decision === "scan_unavailable") looks.push({ key: "scan", verdict: "unknown", text: t("downloads.checked.noScan") });
		else looks.push({ key: "scan", verdict: scan.decision === "fail" ? "bad" : "good", text: name });
	}
	return looks;
}

/**
 * What the Safety Check looked at once a download was finished: the first bytes, inside its archives, and the antivirus.
 *
 * @example
 * ```tsx
 * <DetailChecked torrentId={torrent.id} state={state} />
 * ```
 */
export default function DetailChecked({ torrentId, state }: { torrentId: number; state: string }): ReactNode {
	// Hooks
	const t = useT();
	// The state is part of the key: another check writes new lines.
	const { data } = useQuery({ ...safetyEventsOptions(torrentId, state), enabled: isTauriRuntime() });

	// Constants
	const looks = looksOf(data ?? [], t);

	if (looks.length === 0) return null;

	return (
		<section data-checked className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[12.5px]">
			<h3 className="font-medium text-muted-foreground">{t("downloads.checked.title")}</h3>
			<ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0">
				{looks.map(({ key, verdict, text }) => {
					const { icon: Glyph, className } = GLYPH[verdict];
					return (
						<li key={key} data-verdict={verdict} className="inline-flex items-center gap-1.5">
							<Glyph aria-hidden weight="fill" className={cn("size-4 shrink-0", className)} />
							{verdict === "bad" && <span className="sr-only">{t("downloads.checked.failed")}: </span>}
							{text}
						</li>
					);
				})}
			</ul>
		</section>
	);
}
