import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import { useState, type ReactNode } from "react";
import useFollowing from "./utils/useFollowing.ts";
import usePersonFollows from "./utils/usePersonFollows.ts";
import useGroups from "./utils/useGroups.ts";
import { MINUTE } from "./utils/agenda.ts";

import RuleEditor, { type Edited } from "./parts/rule/RuleEditor.tsx";
import FollowingHeader from "./parts/FollowingHeader.tsx";
import LogDialog from "./parts/rule/LogDialog.tsx";
import FollowingEmpty from "./parts/FollowingEmpty.tsx";
import FollowingTabs from "./parts/FollowingTabs.tsx";

type Open<T> = { one: T; open: boolean };

/** Until everything is known: its place, or what went wrong. */
function FollowingWait({ error, onRetry }: { error: string | null; onRetry: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return error ? (
		<div className="flex flex-wrap items-center gap-3">
			<FormError>{error}</FormError>
			<Button type="button" variant="outline" onClick={onRetry} className="h-8 rounded-full px-4 text-[13px]">
				{t("following.retry")}
			</Button>
		</div>
	) : (
		<div aria-hidden className="h-76 rounded-3xl bg-foreground/4" />
	);
}

/**
 * Following (F10, F25, F116): what comes out next of the series that are followed, what waits for the user, what is new, the week, the rules,
 * the radar, and the groups and people. Contract: `docs/reference/trackers-rules.md` §9.
 *
 * @example
 * ```tsx
 * <Route path="/Following" element={<FollowingPage />} />
 * ```
 */
export default function FollowingPage(): ReactNode {
	// State
	// Kept while it closes, so the dialog does not go empty on its way out.
	const [edited, setEdited] = useState<Open<Edited> | null>(null);
	const [logged, setLogged] = useState<Open<{ seriesId: number; name: string }> | null>(null);

	// Hooks
	const { mode } = useLayout();
	const now = useNow(MINUTE);
	const following = useFollowing(mode);
	const { main } = useSettingsSlice("trackers").value;
	const { groups } = useGroups(mode);
	const { people } = usePersonFollows(mode);
	const [params] = useUrlParams();
	useAmbientFocus(null, "calm");

	// Constants
	/** Of manga, and in Local, the Calendar only has what is the user's already. */
	const offers = mode === "anime" && main !== "local";
	const { overview, rows, error } = following;
	const known = overview && rows && groups && people;
	const hasRules = Boolean(rows?.length);
	const hasGroups = Boolean(groups?.length);
	const nothing = !hasRules && !hasGroups && !people?.length && params.get("tab") !== "people";

	return (
		<PageShell data-page="following">
			<PageShell.Item>
				<FollowingHeader
					mode={mode}
					now={now}
					count={rows?.length ?? null}
					onRun={following.runNow}
					offers={offers}
					looks={hasRules || hasGroups}
					looking={following.looking}
					lastLookAt={overview?.lastLookAt ?? null}
				/>
			</PageShell.Item>
			<PageShell.Item className="flex flex-col gap-7">
				{!known ? (
					<FollowingWait error={error} onRetry={following.retry} />
				) : nothing ? (
					<FollowingEmpty mode={mode} offers={offers} />
				) : (
					<FollowingTabs
						mode={mode}
						now={now}
						rows={rows}
						overview={overview}
						following={following}
						onLog={(one): void => setLogged({ one, open: true })}
						onEdit={(one): void => setEdited({ one, open: true })}
					/>
				)}
			</PageShell.Item>
			{edited && (
				<RuleEditor mode={mode} open={edited.open} edited={edited.one} key={edited.one.seriesId} onClose={(): void => setEdited({ ...edited, open: false })} />
			)}
			{logged && (
				<LogDialog
					mode={mode}
					open={logged.open}
					name={logged.one.name}
					seriesId={logged.one.seriesId}
					onClose={(): void => setLogged({ ...logged, open: false })}
				/>
			)}
		</PageShell>
	);
}
