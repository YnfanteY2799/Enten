import WatchingSafetyStep from "@/components/pages/Setup/steps/WatchingSafetyStep.tsx";
import WelcomeStep from "@/components/pages/Setup/steps/WelcomeStep.tsx";
import FoldersStep from "@/components/pages/Setup/steps/FoldersStep.tsx";
import SourcesStep from "@/components/pages/Setup/steps/SourcesStep.tsx";
import ScreensStep from "@/components/pages/Setup/steps/ScreensStep.tsx";
import ReadyStep from "@/components/pages/Setup/steps/ReadyStep.tsx";
import ModeStep from "@/components/pages/Setup/steps/ModeStep.tsx";
import LookStep from "@/components/pages/Setup/steps/LookStep.tsx";
import LockStep from "@/components/pages/Setup/steps/LockStep.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import {
	SETUP_STEP_COUNT,
	SETUP_READY_STEP,
	SETUP_SCREENS_STEP,
	SETUP_SOURCES_STEP,
	SETUP_WATCHING_STEP,
	type SetupSourcesChoice,
} from "@/components/pages/Setup/utils/setup.ts";

import type { SetupFoldersForm } from "@/components/pages/Setup/utils/useSetupFolders.ts";
import type { ReactNode } from "react";

type SetupStepBodyProps = {
	onRegisterFoldersCommit: (commit: () => void) => void;
	sourcesChoice: SetupSourcesChoice | undefined;
	foldersForm: SetupFoldersForm;
	onLockReadyChange: (ready: boolean) => void;
	onJump: (step: number) => void;
	onImportList: () => void;
	onRestored: () => void;
	step: number;
};

/**
 * Renders the active Setup step card body for the current step index.
 */
export default function SetupStepBody(props: SetupStepBodyProps): ReactNode {
	// Props
	const { step, sourcesChoice, onRestored, onImportList, onRegisterFoldersCommit, foldersForm, onLockReadyChange, onJump } = props;

	// Hooks
	const t = useT();

	switch (step) {
		case 0:
			return <WelcomeStep onRestored={onRestored} onImportList={onImportList} />;
		case 1:
			return <ModeStep />;
		case 2:
			return <FoldersStep onRegisterCommit={onRegisterFoldersCommit} form={foldersForm} />;
		case 3:
			return <LookStep />;
		case 4:
			return <LockStep onReadyChange={onLockReadyChange} />;
		case SETUP_SOURCES_STEP:
			return <SourcesStep initialChoice={sourcesChoice} />;
		case SETUP_WATCHING_STEP:
			return <WatchingSafetyStep />;
		case SETUP_SCREENS_STEP:
			return <ScreensStep />;
		case SETUP_READY_STEP:
			return <ReadyStep onJump={onJump} />;
		default:
			return (
				<>
					<p className="font-heading text-2xl font-semibold tracking-tight">{t("setup.stubTitle", { step: step + 1, count: SETUP_STEP_COUNT })}</p>
					<p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("setup.stubHint")}</p>
				</>
			);
	}
}
