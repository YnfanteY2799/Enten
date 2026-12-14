import WelcomeStep from "@/components/pages/Setup/steps/WelcomeStep.tsx";
import ModeStep from "@/components/pages/Setup/steps/ModeStep.tsx";
import FoldersStep from "@/components/pages/Setup/steps/FoldersStep.tsx";
import LookStep from "@/components/pages/Setup/steps/LookStep.tsx";
import LockStep from "@/components/pages/Setup/steps/LockStep.tsx";
import SourcesStep from "@/components/pages/Setup/steps/SourcesStep.tsx";
import WatchingSafetyStep from "@/components/pages/Setup/steps/WatchingSafetyStep.tsx";
import ScreensStep from "@/components/pages/Setup/steps/ScreensStep.tsx";
import ReadyStep from "@/components/pages/Setup/steps/ReadyStep.tsx";
import {
	SETUP_READY_STEP,
	SETUP_SCREENS_STEP,
	SETUP_SOURCES_STEP,
	SETUP_STEP_COUNT,
	SETUP_WATCHING_STEP,
	type SetupSourcesChoice,
} from "@/components/pages/Setup/utils/setup.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import type { ReactNode } from "react";

type SetupStepBodyProps = {
	step: number;
	sourcesChoice: SetupSourcesChoice | undefined;
	onRestored: () => void;
	onImportList: () => void;
	onRegisterFoldersCommit: (commit: () => void) => void;
	onLockReadyChange: (ready: boolean) => void;
	onJump: (step: number) => void;
};

/**
 * Renders the active Setup step card body for the current step index.
 */
export default function SetupStepBody({
	step,
	sourcesChoice,
	onRestored,
	onImportList,
	onRegisterFoldersCommit,
	onLockReadyChange,
	onJump,
}: SetupStepBodyProps): ReactNode {
	// Hooks
	const t = useT();

	switch (step) {
		case 0:
			return <WelcomeStep onRestored={onRestored} onImportList={onImportList} />;
		case 1:
			return <ModeStep />;
		case 2:
			return <FoldersStep onRegisterCommit={onRegisterFoldersCommit} />;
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
					<p className="font-heading text-2xl font-semibold tracking-tight">
						{t("setup.stubTitle", { step: step + 1, count: SETUP_STEP_COUNT })}
					</p>
					<p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("setup.stubHint")}</p>
				</>
			);
	}
}
