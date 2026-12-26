import { netCheckRun, type NetCheckEvent, type NetCheckState, type NetCheckStep } from "@/api/Network/index.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import type { IntlState } from "@/utils/i18n/types.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";

import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

const CHECK_TIMEOUT_MS = 12_000;

function upsertStep(steps: ReadonlyArray<NetCheckStep>, step: NetCheckStep): Array<NetCheckStep> {
	const index = steps.findIndex((row) => row.id === step.id);
	if (index < 0) return [...steps, step];
	return steps.map((row, i) => (i === index ? step : row));
}

function portCount(detail: string): number {
	const match = /Reachable: (\d+)/.exec(detail);
	if (match === null || match[1] === undefined) return 0;
	const count = Number(match[1]);
	return Number.isFinite(count) ? count : 0;
}

function titleKey(id: string): string {
	switch (id) {
		case "internet":
			return "settings.network.check.internet";
		case "connection":
			return "settings.network.check.connection";
		case "port":
			return "settings.network.check.port";
		case "upnp":
			return "settings.network.check.upnp";
		case "dht":
			return "settings.network.check.dht";
		case "trackers":
			return "settings.network.check.trackers";
		default:
			return "settings.network.check.run";
	}
}

function stateKey(state: NetCheckState): string {
	switch (state) {
		case "run":
			return "settings.network.check.state.run";
		case "ok":
			return "settings.network.check.state.ok";
		case "warn":
			return "settings.network.check.state.warn";
		case "bad":
			return "settings.network.check.state.bad";
	}
}

function toneClass(state: NetCheckState): string {
	switch (state) {
		case "ok":
			return "text-foreground";
		case "bad":
			return "text-destructive";
		case "warn":
		case "run":
			return "text-muted-foreground";
	}
}

function detailText(step: NetCheckStep, t: IntlState["t"]): string {
	if (step.state === "run") return t("settings.network.check.state.run");
	switch (step.id) {
		case "internet":
			if (step.state === "bad") return t("settings.network.check.internetBad");
			if (step.state === "warn") return t("settings.network.check.internetWarn");
			return t("settings.network.check.internetOk");
		case "connection":
			if (!step.detail) return t("settings.network.check.connectionNone");
			return step.state === "ok"
				? t("settings.network.check.connectionOk", { name: step.detail })
				: t("settings.network.check.connectionWarn", { name: step.detail });
		case "port":
			return step.state === "ok" ? t("settings.network.check.portOk", { n: portCount(step.detail) }) : t("settings.network.check.portWarn");
		case "upnp":
			return step.state === "ok" ? t("settings.network.check.upnpOk") : t("settings.network.check.upnpWarn");
		case "dht":
			return t("settings.network.check.dhtWarn");
		case "trackers":
			return t("settings.network.check.trackersWarn");
		default:
			return step.detail;
	}
}

function diagnosisText(steps: ReadonlyArray<NetCheckStep>, t: IntlState["t"]): string {
	const internet = steps.find((step) => step.id === "internet");
	if (internet?.state === "bad") return t("settings.network.check.diagnosisNone");
	const port = steps.find((step) => step.id === "port");
	if (port?.state === "warn") return t("settings.network.check.diagnosisPort");
	const upnp = steps.find((step) => step.id === "upnp");
	if (upnp?.state === "warn") return t("settings.network.check.diagnosisUpnp");
	if (port?.state === "ok") return t("settings.network.check.diagnosisOk");
	return t("settings.network.check.diagnosisUnknown");
}

/**
 * One button that walks internet, adapter, inbound peers, UPnP, DHT and trackers.
 *
 * Trap: `#/Settings?g=network&check=done` runs once. Zero inbound peers is a warning, never "closed".
 *
 * @example
 * ```tsx
 * <ConnectionCheckGroup />
 * ```
 */
export default function ConnectionCheckGroup(): ReactNode {
	// Refs
	const handleRef = useRef<string | null>(null);
	const pendingRef = useRef<Array<NetCheckEvent>>([]);
	const autoRanRef = useRef<boolean>(false);
	const runIdRef = useRef<number>(0);
	const stopTimerRef = useRef<number | null>(null);

	// State
	const [steps, setSteps] = useState<Array<NetCheckStep>>([]);
	const [running, setRunning] = useState<boolean>(false);
	const [finished, setFinished] = useState<boolean>(false);
	/** It ran out of time, or could not start. */
	const [unfinished, setUnfinished] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const [searchParams] = useSearchParams();

	// Constants
	const autoCheck = searchParams.get("check");
	const diagnosis = finished ? diagnosisText(steps, t) : "";

	// Memoized Functions
	const accept = useCallback((event: NetCheckEvent): void => {
		const current = handleRef.current;
		if (current === null) {
			pendingRef.current.push(event);
			return;
		}
		if (event.handle !== current) return;
		setSteps((prev) => upsertStep(prev, event.step));
		if (event.diagnosis === undefined) return;
		setFinished(true);
		setRunning(false);
		setUnfinished(false);
		if (stopTimerRef.current !== null) {
			window.clearTimeout(stopTimerRef.current);
			stopTimerRef.current = null;
		}
	}, []);

	const listenReadyRef = useTauriEvent<NetCheckEvent>("enten:net-check", accept);

	/** A step that never got its answer goes away: it would say "Checking" for ever. */
	const giveUp = useCallback((): void => {
		setRunning(false);
		setUnfinished(true);
		setSteps((prev) => prev.filter((step) => step.state !== "run"));
	}, []);

	const runCheck = useCallback((): void => {
		if (!isTauriRuntime()) return;
		const runId = runIdRef.current + 1;
		runIdRef.current = runId;
		if (stopTimerRef.current !== null) {
			window.clearTimeout(stopTimerRef.current);
			stopTimerRef.current = null;
		}
		handleRef.current = null;
		pendingRef.current = [];
		setSteps([]);
		setFinished(false);
		setUnfinished(false);
		setRunning(true);
		void (async (): Promise<void> => {
			await listenReadyRef.current;
			if (runIdRef.current !== runId) return;
			try {
				const started = await netCheckRun();
				if (runIdRef.current !== runId) return;
				handleRef.current = started.handle;
				const queued = pendingRef.current;
				pendingRef.current = [];
				for (const event of queued) accept(event);
				stopTimerRef.current = window.setTimeout(() => {
					if (runIdRef.current === runId) giveUp();
				}, CHECK_TIMEOUT_MS);
			} catch {
				if (runIdRef.current === runId) giveUp();
			}
		})();
	}, [accept, giveUp, listenReadyRef]);

	// Effects
	useEffect(() => {
		return (): void => {
			if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
		};
	}, []);

	useEffect(() => {
		if (autoCheck !== "done" || autoRanRef.current) return;
		autoRanRef.current = true;
		runCheck();
	}, [autoCheck, runCheck]);

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.check")}</SettingGroupTitle>
			<SettingRow title={t("settings.network.check.run")} hint={t("settings.network.check.hint")}>
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="rounded-full"
					disabled={running}
					state={running ? "loading" : "idle"}
					loadingText={t("settings.network.check.running")}
					onClick={runCheck}
				>
					{t("settings.network.check.run")}
				</Button>
			</SettingRow>
			{steps.length > 0 && (
				<ul aria-live="polite" className="flex flex-col">
					{steps.map((step) => (
						<li
							key={step.id}
							className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/50 py-2.5 text-[13px] last:border-b-0"
						>
							<span className="font-medium text-foreground">{t(titleKey(step.id))}</span>
							<span className={toneClass(step.state)}>
								<span className="sr-only">{t(stateKey(step.state))}. </span>
								{detailText(step, t)}
							</span>
						</li>
					))}
				</ul>
			)}
			{finished && <p className="pt-3 text-[13.5px] text-foreground">{diagnosis}</p>}
			{unfinished && (
				<p role="status" className="pt-3 text-[13.5px] text-foreground">
					{t("settings.network.check.unfinished")}
				</p>
			)}
		</>
	);
}
