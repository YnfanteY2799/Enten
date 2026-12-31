import { trackersMapUpdate, trackersStatusOptions, type TrackersStatus } from "@/api/Trackers/index.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { TRACKER_NAMES, TRACKERS, type MainTracker } from "@/utils/consts/trackers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import useMainTracker from "@/utils/hooks/useMainTracker.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useState, type ReactNode } from "react";
import IdMapDialog from "./IdMapDialog.tsx";
import ClientIdRow from "./ClientIdRow.tsx";

/**
 * Settings → Sources & sync: who tells Enten about series, the user's own client ID for MyAnimeList, and the list of IDs
 * (`docs/reference/trackers-rules.md` §2–§4).
 *
 * @example
 * ```tsx
 * <TrackersGroup />
 * ```
 */
export default function TrackersGroup(): ReactNode {
	// State
	const [asking, setAsking] = useState<boolean>(false);

	// Hooks
	const { t, intl } = useIntl();
	const client = useQueryClient();
	const { main, status, can, pick, busy, error } = useMainTracker();
	const { mutate: fetchMap, isPending: fetching } = useMutation({
		mutationFn: trackersMapUpdate,
		onSuccess: (map) => {
			client.setQueryData(trackersStatusOptions.queryKey, (prev) => prev && { ...prev, map });
			showToast({ key: "trackers", tone: "done", text: t("trackers.map.did") });
		},
		onError: (cause) => showToast({ key: "trackers", tone: "error", text: t("trackers.map.failed", { error: ipcMessage(cause, t("undo.failed")) }) }),
	});

	// Constants
	const why = status?.providers.find(({ id }) => id === main)?.why ?? null;
	const map = status?.map ?? null;

	// Functions
	function onPick(next: MainTracker): void {
		if (next === main || busy) return;
		pick(next, (now: TrackersStatus | null) => {
			if (now && now.map === null && next !== "local") setAsking(true);
		});
	}

	function renderHint(): ReactNode {
		return (
			<>
				{t(`trackers.about.${main}`)} {t("trackers.keeps")}
				{why !== null && (
					<span role="status" className="mt-1 block text-foreground">
						{t(`trackers.why.${why === "refused" && status?.malClient === "own" ? "refusedOwn" : why}`, { name: TRACKER_NAMES[main] })}
					</span>
				)}
				{why !== "no_client_id" && !can("mal") && <span className="mt-1 block">{t("trackers.why.no_client_id")}</span>}
			</>
		);
	}

	return (
		<>
			<SettingGroupTitle>{t("trackers.group")}</SettingGroupTitle>
			<SegmentedRow
				value={main}
				disabled={busy}
				onChange={onPick}
				hint={renderHint()}
				title={t("trackers.main")}
				options={TRACKERS.map((id) => ({ value: id, label: id === "local" ? t("trackers.local") : TRACKER_NAMES[id], disabled: !can(id) }))}
			/>
			{error !== null && <FormError className="py-3">{t("trackers.failed", { error: ipcMessage(error, t("undo.failed")) })}</FormError>}
			{main !== "local" && (
				<SettingRow
					title={t("trackers.map")}
					hint={
						map
							? t("trackers.map.has", { count: map.entries, when: intl.formatDate(map.at, { day: "numeric", month: "long", year: "numeric" }) })
							: t("trackers.map.none")
					}
				>
					<Button
						type="button"
						variant="outline"
						disabled={fetching || !isTauriRuntime()}
						className="h-9 rounded-full px-4 text-[13px]"
						onClick={(): void => fetchMap()}
					>
						{t(fetching ? "trackers.map.busy" : map ? "trackers.map.update" : "trackers.map.get")}
					</Button>
				</SettingRow>
			)}
			<ClientIdRow own={status?.malClient === "own"} />
			<IdMapDialog open={asking} onFetch={(): void => fetchMap()} onClose={(): void => setAsking(false)} />
		</>
	);
}
