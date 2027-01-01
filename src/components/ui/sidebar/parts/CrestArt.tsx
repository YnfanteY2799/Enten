import { m } from "motion/react";
import { u } from "../utils/crests.ts";
import DitherSvg from "./DitherSvg.tsx";
import { GLYPH_ART } from "@/components/ui/animated/Icons/Brand/enten-icon-art.ts";
import { toKatanaTransform, toKoiTransform } from "@/components/ui/animated/Icons/Brand/enten-icon-svg.ts";

import type { CrestArtId } from "../utils/crests.ts";
import type { Transition } from "motion/react";
import type { ReactElement, ReactNode } from "react";

type CrestArtProps = { art: CrestArtId; reduce: boolean };

const GRID = { viewBox: "0 0 88 40", preserveAspectRatio: "xMaxYMid meet" } as const;
const LAYER = { aspectRatio: "88 / 40" } as const;

/** Maple leaf on a 20 × 20 box centred on 0, stem included. */
export const MAPLE = "M0-10L2-5L5-7L4.2-2.5L9-3.5L6.5 .5L8.5 2L3 2.6L2.2 5L0 3.8L-2.2 5L-3 2.6L-8.5 2L-6.5 .5L-9-3.5L-4.2-2.5L-5-7L-2-5Z";

const SPIN = { duration: 6.5, ease: "linear", repeat: Number.POSITIVE_INFINITY } as const;
/** A candle behind the face: slow, shallow dips, well under three a second. */
const FLICKER: Transition = { duration: 3.2, ease: "easeInOut", repeat: Number.POSITIVE_INFINITY, times: [0, 0.3, 0.45, 0.7, 1] };

/**
 * One drawing on the crest's 88 × 40 grid, right-aligned and as tall as the crest, shown as a dithered sprite.
 * `flat` skips the light-to-dark shading, for a part that should glow.
 */
function Layer({ children, flat = false }: { children: ReactElement; flat?: boolean }): ReactNode {
	return (
		<DitherSvg className="absolute top-0 right-0 h-full" style={LAYER} shade={!flat}>
			{children}
		</DitherSvg>
	);
}

/** The reveal for the app mark: it comes in along the blade, handle to tip, as the old ensō was drawn. */
const MARK_WIPE = { delay: 0.18, duration: 0.7 } as const;
/** The icon's 1024 canvas, laid over the right 40 × 40 of the crest grid. */
const MARK_PLACE = `translate(48 0) scale(${String(40 / 1024)})`;

/**
 * The app mark, from the icon's own small-size drawing: the two koi and the blade across them.
 * Inks: k1 the red koi, k2 the black koi and the grip, k3 the steel, k4 the gold fittings and the eye.
 */
function IconMark({ reduce }: { reduce: boolean }): ReactNode {
	const { koi, swords } = GLYPH_ART;
	const sword = swords.magatsumi;
	return (
		<DitherSvg className="absolute top-0 right-0 h-full" style={LAYER} wipe={reduce ? undefined : MARK_WIPE}>
			<svg aria-hidden {...GRID}>
				<g transform={MARK_PLACE}>
					<g transform={toKoiTransform(GLYPH_ART)}>
						<path d={koi.fins.red.outline} fill="var(--k1)" />
						<path d={koi.fins.black.outline} fill="var(--k2)" />
						<path d={koi.disc} fill="var(--k1)" />
						<path d={koi.blackHalf} fill="var(--k2)" />
						<path d={koi.eyes.paper} fill="var(--k4)" />
						<path d={koi.eyes.ink} fill="var(--k2)" />
					</g>
					<g transform={toKatanaTransform(GLYPH_ART)}>
						<path d={sword.tsuka} fill="var(--k2)" />
						<path d={sword.kashira} fill="var(--k4)" />
						<path d={sword.blade} fill="var(--k3)" />
						<path d={sword.habaki} fill="var(--k4)" />
						<path d={sword.tsuba} fill="var(--k4)" />
					</g>
				</g>
			</svg>
		</DitherSvg>
	);
}

/** A red spider lily on its bare stem: six thin curled petals and long stamens. */
function SpiderLily({ x, y, r, base }: { x: number; y: number; r: number; base: number }): ReactNode {
	const petals = [0, 60, 120, 180, 240, 300].map((a) => {
		const t = (a * Math.PI) / 180;
		const ex = x + Math.cos(t) * r;
		const ey = y + Math.sin(t) * r * 0.55 - r * 0.25;
		return {
			a,
			petal: `M${String(x)} ${String(y)}Q${String(x + Math.cos(t) * r * 0.6)} ${String(y + Math.sin(t) * r * 0.5)} ${String(ex)} ${String(ey)}`,
			stamen: `M${String(x)} ${String(y)}L${String(x + Math.cos(t) * r * 1.35)} ${String(y - r * 0.9)}`,
		};
	});
	return (
		<g strokeLinecap="round" fill="none">
			<path d={`M${String(x)} ${String(base)}Q${String(x + 0.6)} ${String((y + base) / 2)} ${String(x)} ${String(y)}`} stroke="var(--k3)" strokeWidth={0.8} />
			{petals.map((p) => (
				<path key={p.a} d={p.petal} stroke="var(--k1)" strokeWidth={1.3} />
			))}
			{petals.map((p) => (
				<path key={`s${String(p.a)}`} d={p.stamen} stroke="var(--k4)" strokeWidth={0.45} />
			))}
		</g>
	);
}

function Bloom({ x, y, r, petal = "var(--k1)", heart = "var(--k3)" }: { x: number; y: number; r: number; petal?: string; heart?: string }): ReactNode {
	return (
		<g transform={`translate(${String(x)} ${String(y)})`}>
			{[0, 72, 144, 216, 288].map((a) => (
				<ellipse key={a} cx={0} cy={-r * 0.55} rx={r * 0.42} ry={r * 0.56} transform={`rotate(${String(a)})`} fill={petal} />
			))}
			<circle r={r * 0.27} fill={heart} />
		</g>
	);
}

function Crescent({ x, y, r }: { x: number; y: number; r: number }): ReactNode {
	return (
		<path
			fill="var(--k3)"
			d={`M${String(x)} ${String(y - r)}a${String(r)} ${String(r)} 0 1 0 ${String(r * 0.95)} ${String(r * 1.35)}a${String(r * 0.82)} ${String(r * 0.82)} 0 1 1 ${String(-r * 0.95)} ${String(-r * 1.35)}z`}
		/>
	);
}

function Flake({ x, y, r }: { x: number; y: number; r: number }): ReactNode {
	return (
		<g transform={`translate(${String(x)} ${String(y)})`} stroke="var(--k2)" strokeWidth={1} strokeLinecap="round">
			{[0, 60, 120].map((a) => (
				<g key={a} transform={`rotate(${String(a)})`}>
					<path d={`M0 ${String(-r)}V${String(r)}`} />
					<path d={`M${String(-r * 0.3)} ${String(-r * 0.75)}L0 ${String(-r * 0.45)}L${String(r * 0.3)} ${String(-r * 0.75)}`} fill="none" />
					<path d={`M${String(-r * 0.3)} ${String(r * 0.75)}L0 ${String(r * 0.45)}L${String(r * 0.3)} ${String(r * 0.75)}`} fill="none" />
				</g>
			))}
		</g>
	);
}

function Skyline(): ReactNode {
	const towers = [
		[48, 24, 7, 16],
		[56, 15, 8, 25],
		[65, 20, 6, 20],
		[72, 8, 8, 32],
		[81, 17, 7, 23],
	] as const;
	const windows = [
		[50, 27],
		[52.6, 31],
		[58, 18],
		[61, 22],
		[58, 26.5],
		[67, 23],
		[69, 29],
		[74, 12],
		[77, 16],
		[74, 20],
		[77, 25.5],
		[83, 20],
		[85.4, 25],
		[83, 30],
	] as const;
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M76 8V2.5" stroke="var(--k1)" strokeWidth={1} />
				{towers.map(([x, y, w, h]) => (
					<rect key={x} x={x} y={y} width={w} height={h} fill="var(--k1)" />
				))}
				{windows.map(([x, y]) => (
					<rect key={`${String(x)}-${String(y)}`} x={x} y={y} width={1.3} height={1.7} fill="var(--k2)" opacity={0.85} />
				))}
				<rect x={57.2} y={30} width={1.6} height={7} rx={0.8} fill="var(--k3)" />
				<rect x={44} y={38.6} width={44} height={1.4} fill="var(--k3)" opacity={0.5} />
			</svg>
		</Layer>
	);
}

function Dunes({ night }: { night: boolean }): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				{night ? <Crescent x={78} y={10} r={5.5} /> : <circle cx={75} cy={13} r={5.5} fill="var(--k3)" />}
				<path d="M40 40Q56 22 72 28T96 24V40Z" fill="var(--k1)" />
				{!night && (
					<g fill="var(--k2)">
						<rect x={63.4} y={21.4} width={1.2} height={3.4} rx={0.5} />
						<circle cx={64} cy={20.6} r={0.85} />
					</g>
				)}
				<path d="M50 40Q66 31 80 34T96 32V40Z" fill="var(--k2)" />
			</svg>
		</Layer>
	);
}

function Blossom(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M92 3C80 6 68 13 54 25M74 10C73 17 74 23 78 29" stroke="var(--k2)" strokeWidth={1.6} strokeLinecap="round" fill="none" />
				<Bloom x={63} y={17} r={6} />
				<Bloom x={80} y={8} r={5} />
				<Bloom x={77.5} y={27} r={4.6} />
				<circle cx={55} cy={24} r={1.8} fill="var(--k3)" />
			</svg>
		</Layer>
	);
}

function Torii(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<g fill="var(--k1)" opacity={0.25}>
					<rect x={58} y={33} width={3} height={5} />
					<rect x={79} y={33} width={3} height={5} />
				</g>
				<path d="M50 8.5Q70 5.5 90 8.5L89 11.2Q70 8.8 51 11.2Z" fill="var(--k2)" />
				<g fill="var(--k1)">
					<rect x={54} y={11} width={32} height={2.2} />
					<rect x={53} y={16.5} width={34} height={2} rx={0.6} />
					<rect x={68.8} y={13} width={2.4} height={3.6} />
					<path d="M58.3 11H61L61.4 32H57.6Z" />
					<path d="M79 11H81.7L82.4 32H78.6Z" />
				</g>
				<path d="M48 32.6H88M56 35.6H84M62 38.2H82" stroke="var(--k3)" strokeWidth={0.8} strokeLinecap="round" opacity={0.6} />
			</svg>
		</Layer>
	);
}

function Noren(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M52 6.5H62V27.5Q57 29.5 52 27.5Z" fill="var(--k1)" />
				<path d="M64 6.5H74V31.5Q69 33.5 64 31.5Z" fill="var(--k2)" />
				<path d="M76 6.5H86V29.5Q81 31.5 76 29.5Z" fill="var(--k1)" />
				<g stroke="var(--k3)" strokeWidth={0.7} fill="none" opacity={0.7}>
					<path d="M52 25a2.5 2.5 0 0 1 5 0a2.5 2.5 0 0 1 5 0M54.5 21.5a2.5 2.5 0 0 1 5 0" />
					<path d="M76 27a2.5 2.5 0 0 1 5 0a2.5 2.5 0 0 1 5 0M78.5 23.5a2.5 2.5 0 0 1 5 0" />
					<circle cx={69} cy={15} r={3} />
				</g>
				<path d="M46 5.5H90" stroke="var(--k2)" strokeWidth={1.6} strokeLinecap="round" />
			</svg>
		</Layer>
	);
}

function Goldfish(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<ellipse cx={70} cy={30} rx={20} ry={7.5} fill="var(--k2)" opacity={0.9} />
				<ellipse cx={74} cy={26.5} rx={4.5} ry={1.3} stroke="var(--k4)" strokeWidth={0.7} fill="none" opacity={0.7} />
				<g transform="rotate(-14 66 28)">
					<path d="M61.6 28Q57 24.2 54.8 26.2Q57.4 28 55.4 30.6Q58 31.4 61.6 28Z" fill="var(--k1)" opacity={0.8} />
					<ellipse cx={66} cy={28} rx={5.2} ry={2.7} fill="var(--k1)" />
				</g>
				<g transform="rotate(10 80 33)">
					<path d="M83.4 33Q86.6 30.6 88 32Q86.4 33.2 87.6 35Q85.8 35.4 83.4 33Z" fill="var(--k3)" opacity={0.8} />
					<ellipse cx={80} cy={33} rx={3.8} ry={2} fill="var(--k3)" />
				</g>
			</svg>
		</Layer>
	);
}

function SpiderLilies(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M44 40Q62 33 92 34V40Z" fill="var(--k2)" />
				<SpiderLily x={58} y={24} r={4.4} base={36} />
				<SpiderLily x={72} y={15} r={5.6} base={35} />
				<SpiderLily x={84} y={22} r={4.6} base={35} />
			</svg>
		</Layer>
	);
}

function Flame(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path
					d="M50 40C50 34 54 32 53 26C57 30 58 33 59 30C59 25 63 22 62 14C67 20 70 25 70 30C72 28 72 24 75 21C77 27 80 30 79 34C82 31 83 29 85 27C87 31 88 35 88 40Z"
					fill="var(--k1)"
				/>
				<path d="M56 40C56 36 58 34 58 31C60 34 61 35 63 31C64 27 65 24 65 20C68 25 69 30 70 33C72 32 73 30 75 27C76 31 78 34 78 40Z" fill="var(--k3)" />
				<path d="M48 40C56 36.6 64 38 70 36.8C76 38 82 36.6 90 38V40Z" fill="var(--k2)" />
			</svg>
		</Layer>
	);
}

function LilyPad(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<circle cx={82} cy={8} r={4.5} fill="var(--k3)" opacity={0.9} />
				<path d="M44 29Q66 27 90 28V40H44Z" fill="var(--k2)" opacity={0.55} />
				<path d="M64 33L72 32.6A8.4 3 0 1 1 71 31.2Z" fill="var(--k1)" />
				<path d="M80 37.2L85.6 36.8A5.8 2.2 0 1 1 85 35.8Z" fill="var(--k1)" opacity={0.85} />
				<g fill="var(--k3)">
					{[0, 60, 120, 180, 240, 300].map((a) => (
						<ellipse key={a} cx={64} cy={30.4} rx={2.6} ry={0.95} transform={`rotate(${String(a)} 64 30.4) translate(2 0)`} />
					))}
				</g>
				<circle cx={64} cy={30.4} r={0.9} fill="var(--k4)" />
			</svg>
		</Layer>
	);
}

function Storm(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<g fill="var(--k1)">
					<circle cx={58} cy={15} r={5} />
					<circle cx={65} cy={11} r={7} />
					<circle cx={74} cy={8.5} r={8} />
					<circle cx={83} cy={11.5} r={6.5} />
					<circle cx={89} cy={15} r={5} />
				</g>
				<path d="M53 15H92V19.5Q72 23 53 19.5Z" fill="var(--k2)" />
				<path d="M73 19L68 29H71.6L66.6 38.5L77.6 25.4H73.4L76.8 19Z" fill="var(--k3)" />
			</svg>
		</Layer>
	);
}

function Anvil(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<circle cx={74} cy={16} r={6} fill="var(--k3)" opacity={0.35} />
				<path d="M50 20.4Q58 20.4 61 18.2H84V22L77 23L75 28L80 31H60L65 28L63 23Q57 23 50 20.4Z" fill="var(--k2)" />
				<rect x={62} y={31} width={16} height={5.4} fill="var(--k2)" />
				<rect x={64} y={16.2} width={18} height={2} fill="var(--k1)" />
				<path d="M46 37.6H90" stroke="var(--k2)" strokeWidth={0.9} opacity={0.5} />
			</svg>
		</Layer>
	);
}

function Quench(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M60 12L71 27" stroke="var(--k1)" strokeWidth={2.2} strokeLinecap="round" />
				<circle cx={71} cy={27.5} r={3.4} fill="var(--k1)" opacity={0.35} />
				<rect x={44} y={27} width={46} height={13} fill="var(--k2)" opacity={0.85} />
				<path d="M71 27L75 32.4" stroke="var(--k1)" strokeWidth={2.2} strokeLinecap="round" opacity={0.45} />
				<path d="M46 27.2H88" stroke="var(--k3)" strokeWidth={0.8} opacity={0.8} />
				<rect x={46} y={25.6} width={42} height={1.6} fill="var(--k2)" />
			</svg>
		</Layer>
	);
}

function Chawan(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M49 31Q53 24 59 25Q56 30 49 31Z" fill="var(--k1)" opacity={0.8} />
				<ellipse cx={71} cy={22} rx={15} ry={3} fill="var(--k1)" />
				<ellipse cx={67} cy={21.6} rx={4} ry={1} fill="var(--k3)" opacity={0.8} />
				<path d="M56 22Q57 35 71 35Q85 35 86 22Q85 25 71 25Q57 25 56 22Z" fill="var(--k2)" />
				<path d="M64 35.6H78" stroke="var(--k2)" strokeWidth={2} strokeLinecap="round" />
			</svg>
		</Layer>
	);
}

function VinylRecord({ reduce }: { reduce: boolean }): ReactNode {
	return (
		<>
			<m.span
				className="absolute"
				style={{ right: u(-5), top: u(3), width: u(34), height: u(34) }}
				animate={reduce ? undefined : { transform: ["rotate(0deg)", "rotate(360deg)"] }}
				transition={SPIN}
			>
				<DitherSvg className="absolute inset-0">
					<svg aria-hidden viewBox="0 0 34 34">
						<circle cx={17} cy={17} r={17} fill="var(--k1)" />
						<g stroke="var(--k2)" strokeWidth={0.45} fill="none" opacity={0.55}>
							<circle cx={17} cy={17} r={14} />
							<circle cx={17} cy={17} r={11.2} />
							<circle cx={17} cy={17} r={8.6} />
						</g>
						<path d="M17 3.5A13.5 13.5 0 0 1 29 10" stroke="var(--k2)" strokeWidth={1.2} strokeLinecap="round" fill="none" opacity={0.75} />
						<circle cx={17} cy={17} r={5.6} fill="var(--k3)" />
						<rect x={16.4} y={12.6} width={1.2} height={2.6} rx={0.6} fill="var(--k1)" opacity={0.6} />
						<circle cx={17} cy={17} r={0.9} fill="var(--k1)" />
					</svg>
				</DitherSvg>
			</m.span>
			<Layer>
				<svg aria-hidden {...GRID}>
					<path d="M89 1.5L82 9.5L76.5 13" stroke="var(--k2)" strokeWidth={1.2} strokeLinecap="round" fill="none" />
					<circle cx={89} cy={1.5} r={2} fill="var(--k2)" />
				</svg>
			</Layer>
		</>
	);
}

function Holly(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M50 27Q53 21 57 24Q59 18 63 21Q66 16 69 20Q66 25 63 25Q60 29 57 27Q54 31 50 27Z" fill="var(--k1)" />
				<path d="M88 14Q85 20 81 17Q79 23 75 20Q72 25 70 21Q73 16 76 16Q79 12 82 14Q85 10 88 14Z" fill="var(--k1)" />
				<path d="M72 24Q78 25 80 30Q84 30 86 35Q80 36 78 32Q74 32 72 24Z" fill="var(--k1)" opacity={0.85} />
				<g fill="var(--k2)">
					<circle cx={70} cy={22.2} r={2.4} />
					<circle cx={73.6} cy={24.8} r={2.2} />
					<circle cx={68.4} cy={26.2} r={2.1} />
				</g>
			</svg>
		</Layer>
	);
}

function Pumpkin({ reduce }: { reduce: boolean }): ReactNode {
	return (
		<>
			<Layer>
				<svg aria-hidden {...GRID}>
					<path d="M71.5 18.5Q71 15 73.5 13.5" stroke="var(--k2)" strokeWidth={2} strokeLinecap="round" fill="none" />
					<g fill="var(--k1)">
						<ellipse cx={64} cy={27} rx={7} ry={8} opacity={0.85} />
						<ellipse cx={80} cy={27} rx={7} ry={8} opacity={0.85} />
						<ellipse cx={72} cy={27} rx={9} ry={9} />
					</g>
					<path d="M72 18.5V35.5M66 19.5Q63 27 66 34.5M78 19.5Q81 27 78 34.5" stroke="var(--k2)" strokeWidth={0.8} opacity={0.3} fill="none" />
				</svg>
			</Layer>
			<m.span className="absolute inset-0" animate={reduce ? undefined : { opacity: [0.7, 1, 0.85, 1, 0.7] }} transition={FLICKER}>
				<Layer flat>
					<svg aria-hidden {...GRID}>
						<path
							d="M65.6 25.4L68.4 20.6L71 25.4ZM73 25.4L75.6 20.6L78.4 25.4ZM65 28.4L67.8 30.6L70 29L72 30.8L74 29L76.2 30.6L79 28.4Q78.4 34.6 72 34.6Q65.6 34.6 65 28.4Z"
							fill="var(--k3)"
						/>
					</svg>
				</Layer>
			</m.span>
		</>
	);
}

function Sunrise(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<circle cx={74} cy={17} r={10.5} fill="var(--k1)" />
				<g fill="var(--k2)">
					<rect x={48} y={22} width={30} height={4} rx={2} />
					<rect x={60} y={28} width={30} height={4} rx={2} />
					<rect x={52} y={34} width={22} height={3.6} rx={1.8} />
				</g>
				<path d="M51 22.6H72M63 28.6H86M55 34.6H70" stroke="var(--k3)" strokeWidth={0.6} strokeLinecap="round" />
			</svg>
		</Layer>
	);
}

function Tanzaku(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M92 0Q80 3 64 7" stroke="var(--k1)" strokeWidth={1.4} fill="none" />
				<g fill="var(--k1)">
					<path d="M66 6Q74 1 82 4Q74 8 66 6Z" />
					<path d="M78 3Q84 5 88 11Q81 9 78 3Z" />
					<path d="M72 5Q69 10 62 12Q64 6 72 5Z" />
				</g>
				<path d="M60 10V13M71 6.5V9M82 8V11" stroke="var(--k1)" strokeWidth={0.5} />
				<rect x={58} y={13} width={4} height={13} rx={0.4} fill="var(--k2)" />
				<rect x={69} y={9} width={4} height={16} rx={0.4} fill="var(--k3)" />
				<rect x={80} y={11} width={4} height={12} rx={0.4} fill="var(--k2)" opacity={0.85} />
			</svg>
		</Layer>
	);
}

function Snow(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M40 40Q60 30 76 34T96 31V40Z" fill="var(--k1)" />
				<Flake x={72} y={15} r={6.5} />
				<Flake x={85} y={25} r={3.5} />
			</svg>
		</Layer>
	);
}

function Maple(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<path d="M68 26Q74 30 76 36" stroke="var(--k3)" strokeWidth={0.9} fill="none" />
				<path d={MAPLE} fill="var(--k1)" transform="translate(68 18) rotate(-15) scale(1.05)" />
				<path d={MAPLE} fill="var(--k2)" transform="translate(83 28) rotate(20) scale(.6)" />
			</svg>
		</Layer>
	);
}

function Grass(): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				<circle cx={78} cy={9} r={3.5} fill="var(--k3)" opacity={0.6} />
				<path
					d="M52 40Q54 32 50 26M64 40Q66 31 63 24M76 40Q78 32 75 25M88 40Q89 33 86 27"
					stroke="var(--k1)"
					strokeWidth={1.4}
					strokeLinecap="round"
					fill="none"
				/>
				<path d="M58 40Q57 30 61 22M70 40Q69 29 73 20M82 40Q81 30 85 22" stroke="var(--k2)" strokeWidth={1.4} strokeLinecap="round" fill="none" />
			</svg>
		</Layer>
	);
}

function Flowers({ night }: { night: boolean }): ReactNode {
	return (
		<Layer>
			<svg aria-hidden {...GRID}>
				{night && <Crescent x={81} y={9} r={5.5} />}
				<path d="M60 40Q61 32 60 24M70 40Q69 28 70 16M80 40Q81 32 80 25M87 40Q86 26 87 14" stroke="var(--k2)" strokeWidth={1} fill="none" />
				<g fill="var(--k2)">
					<ellipse cx={66.6} cy={30} rx={2.6} ry={1} transform="rotate(-30 66.6 30)" />
					<ellipse cx={83.6} cy={33} rx={2.6} ry={1} transform="rotate(25 83.6 33)" />
				</g>
				<Bloom x={60} y={23} r={4.2} />
				{!night && <Bloom x={70} y={15} r={5} />}
				<Bloom x={80} y={24} r={4.2} />
				{!night && <Bloom x={87} y={13} r={4} />}
			</svg>
		</Layer>
	);
}

/**
 * The still part of each crest, dithered like the scenes. The record turns and the lantern face flickers; the rest stays put.
 * Trap: each layer is a raster sprite, so nothing inside its `<svg>` can animate: move or fade the whole layer instead.
 */
export default function CrestArt({ art, reduce }: CrestArtProps): ReactNode {
	switch (art) {
		case "blossom":
			return <Blossom />;
		case "torii":
			return <Torii />;
		case "noren":
			return <Noren />;
		case "icon":
			return <IconMark reduce={reduce} />;
		case "goldfish":
			return <Goldfish />;
		case "spiderLily":
			return <SpiderLilies />;
		case "flame":
			return <Flame />;
		case "lilyPad":
			return <LilyPad />;
		case "storm":
			return <Storm />;
		case "anvil":
			return <Anvil />;
		case "quench":
			return <Quench />;
		case "chawan":
			return <Chawan />;
		case "record":
			return <VinylRecord reduce={reduce} />;
		case "skyline":
			return <Skyline />;
		case "flowers":
		case "moonFlowers":
			return <Flowers night={art === "moonFlowers"} />;
		case "dunes":
		case "nightDunes":
			return <Dunes night={art === "nightDunes"} />;
		case "holly":
			return <Holly />;
		case "pumpkin":
			return <Pumpkin reduce={reduce} />;
		case "sunrise":
			return <Sunrise />;
		case "tanzaku":
			return <Tanzaku />;
		case "snow":
			return <Snow />;
		case "maple":
			return <Maple />;
		case "grass":
			return <Grass />;
	}
}
