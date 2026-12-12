import SettingSection from "./SettingSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type PlaceholderSectionProps = {
	title: string;
	mark: string;
	hintKey: string;
};

/**
 * Stub pane until that settings group is wired.
 *
 * @example
 * ```tsx
 * <PlaceholderSection title="Safety" mark="安全" hintKey="settings.safety.stub" />
 * ```
 */
export default function PlaceholderSection({ title, mark, hintKey }: PlaceholderSectionProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingSection title={title} mark={mark}>
			<p className="py-6 text-[13.5px] leading-relaxed text-muted-foreground">{t(hintKey)}</p>
		</SettingSection>
	);
}
