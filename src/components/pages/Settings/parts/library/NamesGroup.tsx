import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import useNamePreview from "../../utils/useNamePreview.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { KINDS, type NameKind } from "../../utils/namePieces.ts";
import { useState, type ReactNode } from "react";
import TidyNamesRow from "./TidyNamesRow.tsx";
import NameRow from "./NameRow.tsx";

import type { Mode } from "@/types/common.ts";

/**
 * *Names* (D-88): how the files Enten files are called, a template for each kind of the mode. One is edited at a time. Below them, *Tidy names* gives them to the files that are there.
 *
 * @example
 * ```tsx
 * <NamesGroup key={mode} mode={mode} />
 * ```
 */
export default function NamesGroup({ mode }: { mode: Mode }): ReactNode {
	// State
	const [open, setOpen] = useState<NameKind | null>(null);

	// Hooks
	const t = useT();
	const { value: library, ready, patch } = useSettingsSlice("library");
	const { data } = useNamePreview(library.names);

	return (
		<>
			<SettingGroupTitle>{t("settings.names.group")}</SettingGroupTitle>
			<p className="border-b border-border/50 py-3 text-[12.5px] leading-snug text-pretty text-muted-foreground">{t("settings.names.hint")}</p>
			{KINDS[mode].map((kind) => (
				<NameRow
					key={kind}
					kind={kind}
					ready={ready}
					names={library.names}
					open={open === kind}
					onOpen={(on): void => setOpen(on ? kind : null)}
					now={data?.find((one) => one.kind === kind)?.paths[0]}
					onSave={(template): void => patch({ names: { ...library.names, [kind]: template } })}
				/>
			))}
			<TidyNamesRow mode={mode} />
		</>
	);
}
