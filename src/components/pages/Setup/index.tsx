import { useCallback, useEffect, useRef, type ReactNode } from "react";
import DirectionalCaret from "@/components/ui/animated/Icons/DirectionalCaret.tsx";
import SetupBackground from "@/components/pages/Setup/parts/SetupBackground.tsx";
import SetupStepShell from "@/components/pages/Setup/parts/SetupStepShell.tsx";
import SetupProgress from "@/components/pages/Setup/parts/SetupProgress.tsx";
import WelcomeStep from "@/components/pages/Setup/steps/WelcomeStep.tsx";
import ModeStep from "@/components/pages/Setup/steps/ModeStep.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useNavigate, useSearchParams } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import {
	parseSetupStep,
	SETUP_LAST_STEP,
	SETUP_STEP_COUNT,
	SETUP_STEP_REDUCED,
	SETUP_STEP_VARIANTS,
	writeSetupDone,
} from "@/components/pages/Setup/utils/setup.ts";

/**
 * First-run Setup: night pond + card + stepper. Steps 0–1 are Welcome / Mode;
 * later bodies stay stubs until built. Skip / Open Enten / Restore finish into Home.
 *
 * Trap: Continue is a plain `type="button"` (F16 / RC-10 — no form submit).
 * Pond `safeArea` stays static — live card measure would re-layout the pond every height spring frame.
 *
 * @example
 * ```tsx
 * <Route path="/Setup" element={<SetupPage />} />
 * ```
 */
export default function SetupPage(): ReactNode {
	// Refs
	const directionRef = useRef<1 | -1>(1);
	const prevStepRef = useRef<number | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const reduce = Boolean(useReducedMotion());
	const [searchParams, setSearchParams] = useSearchParams();

	// Constants
	const step = parseSetupStep(searchParams.get("step"));
	const variants = reduce ? SETUP_STEP_REDUCED : SETUP_STEP_VARIANTS;
	const isLast = step >= SETUP_LAST_STEP;

	// Memoized Functions
	const finish = useCallback((): void => {
		writeSetupDone(true);
		void navigate("/", { replace: true });
	}, [navigate]);

	const setStep = useCallback(
		(next: number): void => {
			const clamped = Math.min(SETUP_LAST_STEP, Math.max(0, next));
			directionRef.current = clamped >= step ? 1 : -1;
			setSearchParams(
				(prev) => {
					const params = new URLSearchParams(prev);
					params.set("step", String(clamped));
					return params;
				},
				{ replace: true },
			);
		},
		[setSearchParams, step],
	);

	const goForward = useCallback((): void => {
		if (isLast) {
			finish();
			return;
		}
		setStep(step + 1);
	}, [finish, isLast, setStep, step]);

	const goBack = useCallback((): void => {
		if (step <= 0) return;
		setStep(step - 1);
	}, [setStep, step]);

	// Functions
	function stepLabelFor(active: number): string {
		switch (active) {
			case 0:
				return t("setup.welcome.title");
			case 1:
				return t("setup.mode.title");
			default:
				return t("setup.stubTitle", { step: active + 1, count: SETUP_STEP_COUNT });
		}
	}

	// Effects
	useEffect(() => {
		const prev = prevStepRef.current;
		prevStepRef.current = step;
		if (prev === null || prev === step) return;
		directionRef.current = step >= prev ? 1 : -1;
	}, [step]);

	return (
		<main className="relative flex min-h-dvh w-full flex-col text-foreground">
			<SetupBackground />

			<header className="relative z-10 flex shrink-0 items-center justify-end px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
				<Button type="button" variant="ghost" size="sm" onClick={finish} className="text-muted-foreground">
					{t("setup.skip")}
				</Button>
			</header>

			<div className="relative z-10 flex min-h-0 flex-1 items-start justify-center overflow-y-auto px-4 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:items-center">
				<div className="flex w-full max-w-135 flex-col gap-6 rounded-[28px] border border-border/60 bg-card p-6 shadow-2xl sm:p-8">
					<SetupProgress step={step} count={SETUP_STEP_COUNT} label={t("setup.progress")} />

					<SetupStepShell layoutKey={step}>
						<AnimatePresence mode="wait" custom={directionRef.current} initial={false}>
							<m.div
								key={step}
								exit="exit"
								role="group"
								initial="enter"
								animate="center"
								variants={variants}
								custom={directionRef.current}
								aria-label={stepLabelFor(step)}
							>
								{step === 0 ? (
									<WelcomeStep onRestored={finish} />
								) : step === 1 ? (
									<ModeStep />
								) : (
									<>
										<p className="font-heading text-2xl font-semibold tracking-tight">{stepLabelFor(step)}</p>
										<p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("setup.stubHint")}</p>
									</>
								)}
							</m.div>
						</AnimatePresence>
					</SetupStepShell>

					{step <= 0 ? (
						<Button type="button" className="w-full justify-center" onClick={goForward}>
							{t("setup.continue")}
						</Button>
					) : (
						<div className="flex items-center gap-3">
							<Button type="button" variant="secondary" onClick={goBack}>
								<DirectionalCaret dir="left" size="xs" noAnimation />
								{t("setup.back")}
							</Button>
							<Button type="button" className="min-w-0 flex-1 justify-center" onClick={goForward}>
								{isLast ? t("setup.open") : t("setup.continue")}
								{!isLast && <DirectionalCaret dir="right" size="xs" noAnimation />}
							</Button>
						</div>
					)}
				</div>
			</div>
		</main>
	);
}
