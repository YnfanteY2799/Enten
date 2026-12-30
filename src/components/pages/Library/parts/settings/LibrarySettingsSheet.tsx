import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { LIBRARY_GROUPS, LIBRARY_LAYOUTS } from "../../utils/choices.ts";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SheetGroup from "@/components/ui/settings/SheetGroup.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, type ReactNode } from "react";
import CardSettings from "./CardSettings.tsx";
import RemovedSetting from "./RemovedSetting.tsx";
import HiddenRow from "./HiddenRow.tsx";
import Select from "@/components/ui/Select.tsx";
import { Link } from "react-router";

import type { LibraryGroup } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type LibrarySettingsSheetProps = {
	mode: Mode;
	/** The series the card styles are drawn with. */
	sample: LibraryItem;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** *Shelves*: of the open shelf, when it is one of the user's own. */
	group: LibraryGroup;
	onGroup: (group: LibraryGroup) => void;
};

/**
 * The gear's right sheet (D-83): how the shelf stands and how its cards look. The same settings as Settings → Appearance → Library, each
 * change with an undo toast. `#/Library?settings=1` opens it.
 *
 * Why nothing dims behind it: the shelf changes with each press, and that is what to look at.
 *
 * Trap: *Shelves* has no toast. It is a step in the address, so Back undoes it.
 *
 * @example
 * ```tsx
 * <LibrarySettingsSheet mode="anime" sample={item} open={open} onOpenChange={setOpen} group="none" onGroup={setGroup} />
 * ```
 */
export default function LibrarySettingsSheet({ mode, sample, open, onOpenChange, group, onGroup }: LibrarySettingsSheetProps): ReactNode {
	// Hooks
	const t = useT();
	const { value: prefs, ready, patch } = useUndoableSlice("library", true);

	// Effects — after the dialog's own focus, which lands on a button far down: start at the first control.
	useEffect(() => {
		if (!open) return;
		const timer = window.setTimeout(() => {
			document.getElementById("lib-settings-shelf")?.querySelector<HTMLElement>("button, input, select, [role='radio']")?.focus();
		}, 50);
		return (): void => window.clearTimeout(timer);
	}, [open]);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				showCloseButton
				position="right"
				backdrop="transparent"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] leading-tight font-bold tracking-tight">{t("library.settings.title")}</Title>
					<Description className="mt-2 text-[13.5px] text-muted-foreground">{t("library.settings.body")}</Description>
				</Header>
				<div data-library-settings className="-mx-2 mt-4 flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-2 pt-2 pb-6">
					<SheetGroup id="lib-settings-shelf" title={t("library.settings.shelf")} summary={t("library.settings.shelf.summary")}>
						<SegmentedRow
							disabled={!ready}
							value={prefs.view}
							title={t("library.view")}
							hint={t("settings.library.viewHint")}
							options={LIBRARY_LAYOUTS.map((value) => ({ value, label: t(`library.view.${value}`) }))}
							onChange={(view): void => patch({ view }, { name: t("library.view"), value: t(`library.view.${view}`) })}
						/>
						<SettingRow title={t("library.group")} hint={t("library.group.hint")}>
							<Select
								value={group}
								disabled={!ready}
								onChange={onGroup}
								ariaLabel={t("library.group")}
								options={LIBRARY_GROUPS.map((value) => ({ value, label: t(`library.group.${value}`, { mode }) }))}
							/>
						</SettingRow>
						<SwitchRow
							disabled={!ready}
							checked={prefs.groupFranchises}
							title={t("settings.library.stacks")}
							hint={t("settings.library.stacksHint")}
							onChange={(groupFranchises): void =>
								patch({ groupFranchises }, { name: t("settings.library.stacks"), value: t(groupFranchises ? "undo.on" : "undo.off") })
							}
						/>
						<SwitchRow
							disabled={!ready}
							checked={prefs.hoverCard}
							title={t("settings.library.hover")}
							hint={t("settings.library.hoverHint")}
							onChange={(hoverCard): void => patch({ hoverCard }, { name: t("settings.library.hover"), value: t(hoverCard ? "undo.on" : "undo.off") })}
						/>
					</SheetGroup>
					<CardSettings id="lib-settings-cards" mode={mode} sample={sample} />
					<SheetGroup id="lib-settings-hidden" title={t("library.hidden.group")} summary={t("library.hidden.summary")}>
						<HiddenRow mode={mode} />
					</SheetGroup>
					<SheetGroup id="lib-settings-removed" title={t("library.removed.group")} summary={t("library.removed.summary")}>
						<RemovedSetting mode={mode} />
					</SheetGroup>
				</div>
				<Footer>
					<Link to="/Settings?g=appearance" className="text-[13px] font-medium text-primary underline-offset-4 hover:underline">
						{t("library.settings.all")}
					</Link>
				</Footer>
			</Content>
		</Dialog>
	);
}
