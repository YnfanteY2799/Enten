import { SCENE } from "../../utils/sticks.ts";
import { animate } from "motion/react";

type Spark = { x: number; y: number; toX: number; toY: number; seconds: number };

/** A few grains of ink that fly off and are gone. */
function spark(host: HTMLElement, { x, y, toX, toY, seconds }: Spark): void {
	const grain = document.createElement("span");
	grain.className = "pointer-events-none absolute size-1.5 bg-primary";
	grain.style.left = `${x}px`;
	grain.style.top = `${y}px`;
	host.append(grain);
	const frames = ["translate(0px, 0px) scale(1.2)", `translate(${toX}px, ${toY}px) scale(0.4)`];
	void animate(grain, { transform: frames, opacity: [1, 1, 0] }, { duration: seconds, ease: [0.1, 0.7, 0.3, 1] }).then(() => grain.remove());
}

/** Where the stick hits the floor. `force`: 0 to 1. */
export function puff(host: HTMLElement, x: number, force: number): void {
	for (let index = 0; index < 5 + force * 9; index++) {
		const angle = -Math.PI * Math.random();
		const reach = 26 + Math.random() * 90 * force;
		spark(host, { x, y: SCENE.floor - 4, toX: Math.cos(angle) * reach, toY: Math.sin(angle) * reach * 0.55, seconds: 0.38 + Math.random() * 0.26 });
	}
}

/** When the stick opens as the slip. */
export function burst(host: HTMLElement, x: number): void {
	for (let index = 0; index < 34; index++) {
		const angle = Math.random() * Math.PI * 2;
		const reach = 130 + Math.random() * 190;
		spark(host, { x, y: 60 + Math.random() * 420, toX: Math.cos(angle) * reach, toY: Math.sin(angle) * reach * 0.5, seconds: 0.48 + Math.random() * 0.42 });
	}
}
