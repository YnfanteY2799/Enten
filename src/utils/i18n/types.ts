import type { IntlShape } from "@formatjs/intl";

export type AppLocale = "en" | "es";

/** Settings override: pin a catalog, or follow the OS (`system`). */
export type LocalePreference = AppLocale | "system";

export type MessageValues = Record<string, string | number | boolean | Date | null | undefined>;

export type IntlState = {
	/** Resolved catalog in use (`en` | `es`). */
	locale: AppLocale;
	/** What Settings stores: `system` or a pinned locale. */
	preference: LocalePreference;
	setLocale: (preference: LocalePreference) => void;
	intl: IntlShape<string>;
	t: (id: string, values?: MessageValues) => string;
};
