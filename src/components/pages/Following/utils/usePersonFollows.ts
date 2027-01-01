import { peopleFollowSet, peopleFollowsOptions, type PersonFollow } from "@/api/Rules/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { Mode } from "@/types/common.ts";

type Who = Pick<PersonFollow, "id" | "name">;

type PersonFollows = {
	/** By name. `undefined` until it is known. */
	people: ReadonlyArray<PersonFollow> | undefined;
	follow: (person: Who) => void;
	/** Can be undone. */
	unfollow: (person: PersonFollow) => void;
	setAlerts: (person: PersonFollow, alerts: boolean) => void;
	markSeen: (person: PersonFollow) => void;
};

/**
 * The studios and people whose new works are told (F149).
 *
 * @example
 * ```ts
 * const { people, follow } = usePersonFollows("anime");
 * ```
 */
export default function usePersonFollows(mode: Mode): PersonFollows {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = peopleFollowsOptions(mode);
	const { data: people } = useQuery({ ...options, enabled: isTauriRuntime() });

	// Functions
	async function send({ id, name }: Who, change: Parameters<typeof peopleFollowSet>[1]): Promise<boolean> {
		let done = true;
		try {
			await peopleFollowSet(id, change);
		} catch (cause) {
			done = false;
			showToast({ key: `person-${String(id)}`, tone: "error", text: t("rules.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}
		await client.invalidateQueries({ queryKey: options.queryKey });
		return done;
	}

	/** What is shown until the answer is there. */
	function show(person: Who, next: Partial<PersonFollow>): void {
		client.setQueryData(options.queryKey, (prev) => prev?.map((one) => (one.id === person.id ? { ...one, ...next } : one)));
	}

	async function follow(person: Who): Promise<void> {
		if (!(await send(person, { on: true }))) return;
		showToast({
			tone: "done",
			key: `person-${String(person.id)}`,
			text: t("people.follow.done", { name: person.name }),
			undo: () => void send(person, { on: false }),
		});
	}

	async function unfollow(person: PersonFollow): Promise<void> {
		if (!(await send(person, { on: false }))) return;
		showToast({
			key: `person-${String(person.id)}`,
			text: t("rules.unfollowed", { name: person.name }),
			undo: () => void send(person, { on: true, alerts: person.alerts }),
		});
	}

	return {
		people,
		follow: (person) => void follow(person),
		unfollow: (person) => void unfollow(person),
		setAlerts: (person, alerts) => {
			show(person, { alerts });
			void send(person, { on: true, alerts });
		},
		markSeen: (person) => {
			show(person, { fresh: [] });
			void send(person, { on: true, seen: true });
		},
	};
}
