import { groupFollowSet, groupsFollowedOptions, type FollowedGroup, type GroupChange } from "@/api/Rules/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { Mode } from "@/types/common.ts";

type Groups = {
	/** By name. `undefined` until it is known. */
	groups: ReadonlyArray<FollowedGroup> | undefined;
	follows: (name: string) => boolean;
	follow: (name: string) => void;
	/** Can be undone, and gives back the switches too. */
	unfollow: (group: Pick<FollowedGroup, "name"> & Partial<FollowedGroup>) => void;
	change: (group: FollowedGroup, next: Pick<GroupChange, "download" | "newSeries">) => void;
};

/** The name of a group as the backend compares it. */
function keyOf(name: string): string {
	return name.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
}

/**
 * The groups that are followed in a mode (F25). Every change shows at once.
 *
 * @example
 * ```ts
 * const { follows, follow } = useGroups("anime");
 * if (!follows("Aki")) follow("Aki");
 * ```
 */
export default function useGroups(mode: Mode): Groups {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = groupsFollowedOptions(mode);
	const { data: groups } = useQuery({ ...options, enabled: isTauriRuntime() });

	// Functions
	async function send(name: string, change: GroupChange): Promise<boolean> {
		try {
			const all = await groupFollowSet(mode, name, change);
			await client.cancelQueries({ queryKey: options.queryKey });
			client.setQueryData(options.queryKey, all);
			return true;
		} catch (cause) {
			showToast({ key: `group-${name}`, tone: "error", text: t("rules.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
			await client.invalidateQueries({ queryKey: options.queryKey });
			return false;
		}
	}

	async function follow(name: string): Promise<void> {
		if (!(await send(name, { follow: true }))) return;
		showToast({
			key: `group-${name}`,
			tone: "done",
			wrap: true,
			text: t("following.groups.followed", { name }),
			undo: () => void send(name, { follow: false }),
		});
	}

	async function unfollow({ name }: Pick<FollowedGroup, "name">): Promise<void> {
		const known = groups?.find((one) => keyOf(one.name) === keyOf(name));
		if (!(await send(name, { follow: false }))) return;
		showToast({
			key: `group-${name}`,
			text: t("rules.unfollowed", { name }),
			undo: () => void send(name, { follow: true, download: known?.download, newSeries: known?.newSeries }),
		});
	}

	function change(group: FollowedGroup, next: Pick<GroupChange, "download" | "newSeries">): void {
		client.setQueryData(options.queryKey, (prev) => prev?.map((one) => (one.id === group.id ? { ...one, ...next } : one)));
		void send(group.name, { follow: true, ...next });
	}

	return {
		groups,
		change,
		follow: (name) => void follow(name),
		unfollow: (group) => void unfollow(group),
		follows: (name) => Boolean(groups?.some((one) => keyOf(one.name) === keyOf(name))),
	};
}
