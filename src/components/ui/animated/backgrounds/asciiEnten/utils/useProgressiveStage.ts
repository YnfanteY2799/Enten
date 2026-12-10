import { useCallback, useEffect, useRef, useState } from "react";
import { nextStage, resolveProgressive, type ResolvedProgressive } from "./presets.ts";
import type { AsciiSharksVariant, AsciiSharksVariantProp, ProgressiveOptions, ProgressiveStage } from "./types.ts";

interface ProgressiveStageState {
	isProgressive: boolean;
	prog: ResolvedProgressive;
	stage: ProgressiveStage;
	/** the variant actually drawn: the current stage when progressive, else `variant` */
	shown: AsciiSharksVariant;
	/** `from` is the stage the caller saw: an engine that asks twice before it is rebuilt moves the pond on once */
	advance: (to?: ProgressiveStage, from?: ProgressiveStage) => void;
}

/**
 * variant="progressive": the stage is state here, so a step is an ordinary variant change (counts and decorations
 * change, the engine is rebuilt and the fish swim in and out); the engine asks for the step at an egg's climax.
 */
export function useProgressiveStage(variant: AsciiSharksVariantProp, progressive: ProgressiveOptions | undefined): ProgressiveStageState {
	// Refs
	const stageRef = useRef<ProgressiveStage>(resolveProgressive(progressive).startAt);
	const loopRef = useRef<boolean>(false);
	const onStageChangeRef = useRef<ProgressiveOptions["onStageChange"]>(undefined);

	// State
	const [stage, setStage] = useState<ProgressiveStage>(() => resolveProgressive(progressive).startAt);

	// Constants
	const isProgressive = variant === "progressive";
	const prog = resolveProgressive(progressive);
	const shown = isProgressive ? stage : variant;

	// Memoized Functions
	const advance = useCallback((to?: ProgressiveStage, from?: ProgressiveStage): void => {
		const prev = stageRef.current;
		if (from && from !== prev) return;
		const next = to ?? nextStage(prev, loopRef.current);
		if (!next || next === prev) return;
		stageRef.current = next;
		setStage(next);
		try {
			onStageChangeRef.current?.(next, prev);
		} catch {
			/* a throwing callback must not stop the animation */
		}
	}, []);

	// Functions
	function syncRefs(): void {
		loopRef.current = prog.loop;
		onStageChangeRef.current = progressive?.onStageChange;
	}

	// Effects
	useEffect(syncRefs);

	return { isProgressive, prog, stage, shown, advance };
}
