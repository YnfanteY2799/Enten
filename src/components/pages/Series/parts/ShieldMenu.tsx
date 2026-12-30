import { MENU_ITEM, SubMenu } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { seriesSetShield, shieldsOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { CheckIcon, ShieldIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { Menu } from "@base-ui/react/menu";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const CHOICES = ["usual", "on", "off"] as const;

/**
 * *Spoiler shield* of one series, in its *More* menu (F46): as in the settings, on, or off.
 *
 * @example
 * ```tsx
 * <ShieldMenu mode="anime" seriesId={12} />
 * ```
 */
export default function ShieldMenu({ mode, seriesId }: { mode: Mode; seriesId: number }): ReactNode {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: prefs } = useSettingsSlice("spoilers");
	const { data: own } = useQuery({ ...shieldsOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const one = own?.find((each) => each.seriesId === seriesId);
	const now = typeof one?.shield === "boolean" ? (one.shield ? "on" : "off") : "usual";

	// Functions
	async function pick(choice: string): Promise<void> {
		const shield = choice === "usual" ? null : choice === "on";
		const { queryKey } = shieldsOptions(mode);
		client.setQueryData(queryKey, (prev) => [...(prev ?? []).filter((each) => each.seriesId !== seriesId), { seriesId, shield, known: one?.known ?? false }]);
		try {
			await seriesSetShield(seriesId, shield);
		} catch (cause) {
			showToast({ key: "shield", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
			void client.invalidateQueries({ queryKey });
		}
	}

	return (
		<SubMenu icon={ShieldIcon} label={t("series.shield")}>
			<Menu.RadioGroup aria-label={t("series.shield")} value={now} onValueChange={(choice: string): void => void pick(choice)}>
				{CHOICES.map((choice) => (
					<Menu.RadioItem key={choice} value={choice} closeOnClick className={MENU_ITEM}>
						<span className="grid size-4 shrink-0 place-items-center">
							<Menu.RadioItemIndicator>
								<CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
							</Menu.RadioItemIndicator>
						</span>
						{choice === "usual" ? t(one?.known ? "series.shield.known" : "series.shield.usual", { on: String(prefs.enabled) }) : t(`series.shield.${choice}`)}
					</Menu.RadioItem>
				))}
			</Menu.RadioGroup>
		</SubMenu>
	);
}
