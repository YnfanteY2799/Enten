import { createIntl, createIntlCache, type IntlShape } from "@formatjs/intl";
import en from "@locales/en.json";
import es from "@locales/es.json";

import type { AppLocale } from "./types.ts";

const cache = createIntlCache();
const catalogs = { en, es } as const satisfies Record<AppLocale, Record<string, string>>;

export function makeIntl(locale: AppLocale): IntlShape<string> {
	return createIntl({ locale, defaultLocale: "en", messages: catalogs[locale] }, cache);
}
