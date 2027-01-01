import { AHEAD, between, breathe, floating, hopAt, picture, progress, rock, toward, wisps, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { stamp, type Layer, type Pixel } from "../sprites.ts";

const BOX = ["..HHHHHHH..", ".HHHHHHHHH.", "HHHHHHHHHHH", "HKKKKKKKKKH", "HHHHHHHHHHH", "HHVVVVVVVHH", "HHHHHHHHHHH", "....WWW....", "....WWW...."];
const POST = [".WWW.", ".WWW.", ".WWW.", "DDDDD"];
const LETTER = ["VVVVVVVV", "VNVVVVNV", "VVNTTNVV", "VVVTTVVV", "VVVVVVVV"];
const LEFT = 30;
const TOP = 7;
/** Where letters go in. */
const SLOT: Pixel = [LEFT + 5, TOP + 3];

/** The mailbox on its post. The flag is up while there is something in it. */
function mailbox(flag: boolean, shake = 0): Array<Layer> {
	return [
		...stamp(BOX, LEFT + shake, TOP),
		...stamp(POST, LEFT + 3, TOP + 9 + (21 - TOP - 9 - POST.length)),
		...stamp(flag ? ["SSS", "SS.", "N..", "N.."] : ["N...", "NSSS"], LEFT + 11 + shake, flag ? TOP : TOP + 3),
	];
}

const peeking = (at: number): Partial<SceneFrame> => ({ sway: 1, look: [1, 1], sink: breathe(at), eyes: "open" });

const courier = ({ cast, frame }: Stage, at: Pixel): Array<Layer> => floating(picture(cast.flyer.art, frame, 3), at);

/** Kaeru and his mailbox: nobody has written yet. */
export const posting: Scene = {
	rest: () => ({ props: mailbox(false), look: [1, 1], mouth: "flat" }),
	acts: [
		{
			// Is there anything? He looks in. There is nothing.
			length: 60,
			play: (at) => ({
				...peeking(at),
				eyes: at < 30 ? "wide" : at < 48 ? "half" : "calm",
				look: at < 40 ? [1, 1] : AHEAD,
				mouth: at < 30 ? "open" : "flat",
				props: mailbox(false, at > 8 && at < 26 && at % 4 < 2 ? 1 : 0),
				busy: true,
			}),
		},
		{
			// Something comes by, and it has a letter for him.
			length: 110,
			play: (at, stage) => {
				const here: Pixel = [Math.round(-26 + at * 1.5), -9];
				const fall = progress(at, 38, 56);
				const posted = at >= 56;
				if (at >= 74)
					return {
						pose: "hold",
						held: stamp(LETTER, 9, 14),
						eyes: "happy",
						mouth: "laugh",
						look: AHEAD,
						...(at < 82 ? { lift: hopAt(at - 75).lift ?? 0 } : rock(at, 4)),
						props: mailbox(false),
						busy: true,
					};
				return {
					look: posted ? [1, 1] : fall > 0 ? toward(between([32, -6], SLOT, fall)) : toward(here),
					eyes: posted ? "wide" : "open",
					mouth: posted ? "open" : "smile",
					sway: posted ? 1 : 0,
					props: [
						...mailbox(posted, posted && at < 62 && at % 2 ? 1 : 0),
						...(here[0] < 62 ? courier(stage, here) : []),
						...(fall > 0 && !posted ? floating(LETTER, between([32, -6], SLOT, fall)) : []),
					],
					busy: true,
				};
			},
		},
		{
			// Then he writes one himself, and posts it.
			length: 84,
			play: (at) => {
				const way = progress(at, 44, 56);
				return {
					pose: at < 44 ? "hold" : at < 58 ? "wave" : "sit",
					held: at < 44 ? stamp(LETTER, 9, 14) : [],
					look: at < 44 ? [0, 1] : at < 62 ? [1, 1] : AHEAD,
					eyes: at < 44 ? (at % 16 < 8 ? "half" : "open") : at < 62 ? "open" : "happy",
					mouth: at < 30 ? "blep" : at < 62 ? "flat" : "smile",
					sway: at < 44 && at % 6 < 3 ? 1 : 0,
					props: [...mailbox(at >= 56), ...(way > 0 && way < 1 ? floating(LETTER, between([24, 12], SLOT, way)) : [])],
					busy: true,
				};
			},
		},
		{
			// It is for somebody, surely.
			length: 64,
			when: "night",
			play: (at) => ({
				eyes: "closed",
				mouth: at % 20 < 10 ? "flat" : "open",
				sink: 2,
				sway: 1,
				props: [...mailbox(false), ...wisps([22, 4], at, 1)],
				busy: true,
			}),
		},
	],
};
