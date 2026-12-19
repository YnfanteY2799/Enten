import { readUiPrefs, writeUiPrefs } from "@/utils/uiPrefs.ts";

import type { AppLocale, LocalePreference } from "./types.ts";

/** Map a BCP-47 tag to a shipped catalog. Unknown → `en`. */
export function catalogFromTag(tag: string): AppLocale {
	return tag.toLowerCase().startsWith("es") ? "es" : "en";
}

/** OS language when preference is `system`; otherwise the pinned catalog. */
export function resolveLocale(preference: LocalePreference): AppLocale {
	if (preference !== "system") return preference;
	if (typeof navigator === "undefined") return "en";
	return catalogFromTag(navigator.language);
}

export function readLocalePreference(): LocalePreference {
	const { locale } = readUiPrefs();
	return locale === "en" || locale === "es" ? locale : "system";
}

export function writeLocalePreference(locale: LocalePreference): void {
	writeUiPrefs({ locale });
}
