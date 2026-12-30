import usePlay from "@/components/session/utils/usePlay.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";
import { goOnOf } from "./play.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/**
 * The key P for a series: what its button does. When nothing comes next it says so, because a key that does nothing looks broken.
 * Answers true when something opens, so what is open around it can close.
 *
 * @example
 * ```ts
 * const goOn = useGoOn();
 * goOn(item);
 * ```
 */
export default function useGoOn(): (item: LibraryItem) => boolean {
	// Hooks
	const t = useT();
	const play = usePlay();
	const read = useRead();
	const navigate = useNavigate();

	return (item) => {
		const way = goOnOf(item, t);
		if (way?.kind === "play") {
			play(way.target);
			return true;
		}
		if (way?.kind === "read") {
			read(way.target);
			return true;
		}
		if (way) void navigate(way.path);
		else showToast({ key: "go-on", text: t("library.goOn.none", { mode: item.mode, name: item.title }) });
		return false;
	};
}
