import type { ExternalReaderPrefs } from "@/stores/settingsStore.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** "YACReader", out of where it is. */
export function programName(path: string): string {
	return (path.split(/[\\/]/).pop() ?? "").replace(/\.(exe|app)$/i, "");
}

/** What the way to the user's own program is called. */
export function outsideText({ kind, path }: ExternalReaderPrefs, t: IntlState["t"]): string {
	if (kind === "program") return t("reader.outside", { program: programName(path) });
	return t(kind === "system" ? "reader.outside.system" : "reader.outside.none");
}
