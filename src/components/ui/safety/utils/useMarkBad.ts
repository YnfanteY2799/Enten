import { KNOWN_BAD_KEY, safetyMarkBad, type BadThing } from "@/api/Safety/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type MarkBad = (thing: BadThing, name: string, options: { key: string; forget?: () => void }) => void;

/**
 * *This file is bad* (F121): it goes to the recycle bin and is held back from now on, once the toast with *Undo* runs out.
 *
 * @example
 * ```ts
 * const markBad = useMarkBad();
 * markBad({ fileId: file.id }, file.name, { key: `file-${file.id}` });
 * ```
 */
export default function useMarkBad(): MarkBad {
	// Hooks
	const t = useT();
	const client = useQueryClient();

	return (thing, name, { key, forget }) => {
		removeLater({
			key,
			text: t("safety.bad.done", { name }),
			remove: async () => {
				if (isTauriRuntime()) await safetyMarkBad(thing);
			},
			forget: async () => {
				forget?.();
				await Promise.all([client.invalidateQueries({ queryKey: [LIBRARY_KEY] }), client.invalidateQueries({ queryKey: KNOWN_BAD_KEY })]);
			},
			failed: (cause) => t("undo.removeFailed", { name, error: ipcMessage(cause, t("undo.failed")) }),
		});
	};
}
