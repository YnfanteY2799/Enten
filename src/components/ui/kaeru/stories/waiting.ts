import { AHEAD, breathe, hopAt, notes, rock, stars, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { stamp, type Layer } from "../sprites.ts";
import { yawn } from "./idle.ts";

const drawn = ({ frame, timer }: Stage): ReadonlyArray<Layer> => timer.draw(frame % timer.loop);

/** Whatever he is doing, the timer going off comes first. */
function startled({ frame, timer }: Stage): Partial<SceneFrame> {
	const [from, to] = timer.alarm;
	const at = (frame % timer.loop) - from;
	if (at < 0 || at >= to - from) return {};
	return {
		eyes: "wide",
		mouth: "open",
		look: [1, 1],
		sink: at === 0 ? 2 : 0,
		sway: 0,
		puffed: false,
		...(at > 0 && at < 5 ? { pose: "hop", lift: [0, 2, 4, 4, 2][at] ?? 0 } : { pose: "sit" }),
		busy: true,
	};
}

export const waiting: Scene = {
	rest: (stage) => ({ props: drawn(stage), look: [1, 1], mouth: "flat", ...startled(stage) }),
	acts: [
		{
			// He taps a foot, and looks at you as if you could do something about it.
			length: 64,
			play: (at, stage) => ({
				look: at % 32 < 20 ? [1, 1] : AHEAD,
				eyes: at % 32 < 20 ? "open" : "half",
				mouth: "flat",
				...startled(stage),
				props: [...drawn(stage), ...(at % 16 < 10 && at % 4 < 2 ? stamp(["BBBBBB", "HHHHHH", "FFFFFF"], 20, 17) : [])],
				busy: true,
			}),
		},
		{
			// He hums along to nothing.
			length: 64,
			play: (at, stage) => ({
				...rock(at, 4),
				eyes: "closed",
				mouth: at % 16 < 8 ? "open" : "smile",
				...startled(stage),
				props: [...drawn(stage), ...notes([-3, 9], at)],
				busy: true,
			}),
		},
		{
			// It is a long wait.
			length: 84,
			play: (at) => {
				if (at < 30) return { ...yawn(at), busy: true };
				if (at < 62)
					return {
						eyes: at < 40 ? "half" : "closed",
						mouth: "flat",
						sink: Math.min(2, Math.floor((at - 30) / 8)) as 0 | 1 | 2,
						sway: at > 48 ? 1 : 0,
						busy: true,
					};
				return {
					eyes: at < 72 ? "wide" : "open",
					look: at < 72 ? AHEAD : [1, 1],
					lift: hopAt(at - 61).lift ? 2 : 0,
					mouth: at < 68 ? "open" : "flat",
					busy: true,
				};
			},
		},
		{
			// Perhaps it goes faster if he pushes. It does not.
			length: 60,
			play: (at, stage) => ({
				look: [1, 1],
				eyes: at < 44 ? (at % 12 < 6 ? "fierce" : "squeezed") : "half",
				mouth: at < 44 ? "grit" : "flat",
				sway: at < 44 && at % 4 < 2 ? 1 : 0,
				sink: at < 44 ? (at % 4 < 2 ? 1 : 0) : 2,
				...startled(stage),
				busy: true,
			}),
		},
		{
			// Something to do with his hands.
			length: 80,
			when: "day",
			play: (at, stage) => {
				const balls = [0, 1, 2].flatMap((index) => {
					const t = ((at + index * 8) % 24) / 24;
					const x = t < 0.75 ? -2 + (30 * t) / 0.75 : 28 - (30 * (t - 0.75)) / 0.25;
					const y = t < 0.75 ? 9 - 20 * Math.sin((t / 0.75) * Math.PI) : 9;
					return stamp(index === 0 ? ["HH", "HH"] : index === 1 ? ["CC", "CC"] : ["SS", "SS"], Math.round(x) - 1, Math.round(y));
				});
				const dropped = at >= 62;
				return {
					pose: dropped ? "sit" : "cheer",
					beat: at % 6 < 3 ? 0 : 1,
					look: dropped ? AHEAD : [0, -1],
					eyes: dropped ? "half" : "open",
					mouth: dropped ? "flat" : "smile",
					props: [...drawn(stage), ...(dropped ? stamp(["HH.....CC...SS", "HH.....CC...SS"], -18, 19) : balls)],
					busy: true,
				};
			},
		},
		{
			// Stars go round while he waits. He has given up on the timer.
			length: 88,
			when: "night",
			play: (at, stage) => ({
				pose: at > 10 && at < 66 ? "back" : "sit",
				behind: stars(at, Math.min(6, Math.floor(at / 8), Math.floor((88 - at) / 4))),
				sway: at > 30 && at < 50 ? -1 : 0,
				sink: breathe(at, 24),
				eyes: "calm",
				look: at < 66 ? [0, -1] : [1, 1],
				mouth: "flat",
				props: [
					...drawn(stage),
					// One of them falls.
					...(at > 38 && at < 50 ? stamp(["Y...", ".YY.", "...E"], -14 + (at - 38) * 4, -12 + (at - 38)) : []),
				],
				busy: true,
			}),
		},
	],
};
