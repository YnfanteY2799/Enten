import type { AppLocale, LocalePreference } from "./types.ts";

const UI_KEY = "enten.ui";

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
	if (typeof localStorage === "undefined") return "system";
	try {
		const raw = localStorage.getItem(UI_KEY);
		if (!raw) return "system";
		const parsed = JSON.parse(raw) as { locale?: string };
		if (parsed.locale === "en" || parsed.locale === "es" || parsed.locale === "system") return parsed.locale;
		return "system";
	} catch {
		return "system";
	}
}

export function writeLocalePreference(locale: LocalePreference): void {
	if (typeof localStorage === "undefined") return;
	try {
		const raw = localStorage.getItem(UI_KEY);
		const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
		localStorage.setItem(UI_KEY, JSON.stringify({ ...prev, locale }));
	} catch {
		/* ignore quota / private mode */
	}
}
