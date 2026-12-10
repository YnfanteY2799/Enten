import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { readLocalePreference, resolveLocale, writeLocalePreference } from "./locale.ts";
import { makeIntl } from "./makeIntl.ts";

import type { IntlState, LocalePreference, MessageValues } from "./types.ts";

const IntlContext = createContext<IntlState | null>(null);

/**
 * Owns the active ICU catalog. Locale preference lives in `enten.ui` (`system` | `en` | `es`);
 * the resolved catalog drives `document.documentElement.lang`.
 *
 * Trap: must wrap the tree above any `useIntl` / `useT` call. Settings can call `setLocale`
 * later — until then preference defaults to `system` (OS language → `en` or `es`).
 *
 * @example
 * ```tsx
 * <IntlProvider>
 *   <App />
 * </IntlProvider>
 * ```
 */
export default function IntlProvider({ children }: { children: ReactNode }): ReactNode {
	// State
	const [preference, setPreference] = useState<LocalePreference>(() => readLocalePreference());

	// Constants
	const locale = resolveLocale(preference);

	// Memoized Constants
	const intl = useMemo(() => makeIntl(locale), [locale]);

	// Memoized Functions
	const setLocale = useCallback((next: LocalePreference): void => {
		writeLocalePreference(next);
		setPreference(next);
	}, []);

	const t = useCallback((id: string, values?: MessageValues): string => intl.formatMessage({ id }, values), [intl]);

	const value = useMemo<IntlState>(() => ({ locale, preference, setLocale, intl, t }), [locale, preference, setLocale, intl, t]);

	// Effects
	useEffect(() => {
		document.documentElement.lang = locale;
	}, [locale]);

	return <IntlContext value={value}>{children}</IntlContext>;
}

export function useIntl(): IntlState {
	const ctx = useContext(IntlContext);
	if (!ctx) throw new Error("useIntl must be used within IntlProvider");
	return ctx;
}

/** Shorthand for `useIntl().t`. */
export function useT(): IntlState["t"] {
	return useIntl().t;
}
