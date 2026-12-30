import { peopleFavoriteSet, peopleFavoritesOptions, peopleFavoritesReorder, type FavoriteKind, type Person } from "@/api/People/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { listOf, lovedIn } from "./loved.ts";

import type { Mode } from "@/types/common.ts";

type Loved = {
	/** Each list in the user's order. `undefined` until it is known. */
	people: ReadonlyArray<Person> | undefined;
	has: (id: number) => boolean;
	/** Taking the heart away can be undone, and gives back the place too. */
	set: (person: Person, on: boolean) => void;
	order: (list: FavoriteKind, ids: ReadonlyArray<number>) => void;
};

/**
 * The people the user has a heart for (F157). Every change shows at once.
 *
 * @example
 * ```ts
 * const { has, set } = useLoved(mode);
 * <HeartButton title={person.name} on={has(person.id)} onChange={(on) => set(person, on)} />
 * ```
 */
export default function useLoved(mode: Mode): Loved {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const options = peopleFavoritesOptions(mode);
	const { data } = useQuery({ ...options, enabled: isTauriRuntime() });

	// Constants
	const people = data ?? [];

	// Functions
	async function change(work: () => Promise<unknown>, next: ReadonlyArray<Person>): Promise<void> {
		await client.cancelQueries({ queryKey: options.queryKey });
		client.setQueryData(options.queryKey, next);
		try {
			await work();
		} catch (cause) {
			showToast({ key: "people-heart", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
			await client.invalidateQueries({ queryKey: options.queryKey });
		}
	}

	function set(person: Person, on: boolean): void {
		const list = listOf(person.kind);
		const others = people.filter(({ id }) => id !== person.id);
		void change(() => peopleFavoriteSet(mode, list, person.id, on), on ? [...others, person] : others);
		if (on) return;
		showToast({
			key: "people-heart",
			text: t("people.favorite.removed", { name: person.name }),
			undo: () =>
				void change(async () => {
					await peopleFavoriteSet(mode, list, person.id, true);
					await peopleFavoritesReorder(
						mode,
						list,
						lovedIn(people, list).map(({ id }) => id),
					);
				}, people),
		});
	}

	function order(list: FavoriteKind, ids: ReadonlyArray<number>): void {
		const sorted = ids.flatMap((id) => people.find((person) => person.id === id) ?? []);
		void change(() => peopleFavoritesReorder(mode, list, ids), [...people.filter(({ kind }) => listOf(kind) !== list), ...sorted]);
	}

	return { people: data, has: (id) => people.some((person) => person.id === id), set, order };
}
