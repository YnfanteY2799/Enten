import type useSourceActions from "../utils/useSourceActions.ts";
import type useSourceChecks from "../utils/useSourceChecks.ts";
import SourceSheet from "./SourceSheet.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type OpenSourceSheetProps = {
	/** The source of the address. `null`: the sheet is closed. */
	source: Source | null;
	/** The mode's sources, in Search's order. */
	ordered: ReadonlyArray<Source>;
	checks: ReturnType<typeof useSourceChecks>;
	actions: ReturnType<typeof useSourceActions>;
	onClose: () => void;
	onTest: (id: string) => void;
	onEnabledChange: (id: string, enabled: boolean, untilItAnswers?: boolean) => void;
	onMoveTitles: (id: string) => void;
	/** Its preferences or its key changed. */
	onChanged: () => void;
};

/**
 * The sheet of the source in the address (`&sheet=`), with what the page can do to it. Each source starts with a sheet of its own.
 *
 * @example
 * ```tsx
 * <OpenSourceSheet source={source} ordered={ordered} checks={checks} actions={actions} onClose={close} onTest={test} onEnabledChange={setOn} onMoveTitles={move} onChanged={refresh} />
 * ```
 */
export default function OpenSourceSheet(props: OpenSourceSheetProps): ReactNode {
	// Props
	const { source, ordered, checks, actions, onClose, onTest, onEnabledChange, onMoveTitles, onChanged } = props;

	return (
		<SourceSheet
			key={`sheet-${source?.id ?? "closed"}`}
			source={source}
			busy={source !== null && (checks.checkingIds.includes(source.id) || actions.busyId === source.id)}
			health={source ? (checks.healthById[source.id] ?? null) : null}
			onOpenChange={(open: boolean): void => {
				if (!open) onClose();
			}}
			onTest={(): void => {
				if (source) onTest(source.id);
			}}
			onRemove={(): void => {
				if (source) actions.remove(source.id);
			}}
			onEnabledChange={(enabled, untilItAnswers): void => {
				if (source) onEnabledChange(source.id, enabled, untilItAnswers);
			}}
			onPrefsSaved={onChanged}
			onKeyChanged={onChanged}
			onMoveTitles={(): void => {
				if (source) onMoveTitles(source.id);
			}}
			queue={source ? { position: ordered.indexOf(source) + 1, total: ordered.length } : undefined}
			onAskFirst={(): void => {
				if (source) void actions.moveToFront(source.id);
			}}
			onMove={(direction): void => {
				if (source) void actions.move(source.id, direction);
			}}
		/>
	);
}
