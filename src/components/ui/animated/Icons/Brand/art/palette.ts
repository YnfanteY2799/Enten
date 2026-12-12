/**
 * Every colour of the icon, in its light and dark form.
 *
 * `PALETTE.sumi` and friends are CSS `var()` references (with the light value as the fallback), so the drawing never
 * knows which theme is active: `enten-icon.css` gives each variable its value per theme and the browser re-colours the
 * icon with no React render and no repaint of the spinning layers. The CSS file is generated from this table
 * (`toThemeCss`), so there is one place to edit a colour.
 *
 * Light is the original washi-and-sumi mark. Dark keeps the same koi and blade on a deep ink tile: the black koi gets a
 * moonlit rim and a cooler ink so it stays a shape on the dark tile, the vermilion is a notch brighter, and the pale
 * parts (eyes, ripples) flip to washi.
 */

type ThemeColor = { light: string; dark: string };

/**
 * The dark tile follows the app: a faint lift of the text colour over the app background, so it stays distinct from the
 * page and takes the tint of whichever Enten palette is active (`--background` / `--foreground` are Enten's tokens).
 * Only meaningful while the app itself is dark, so it is defined under `.dark` only (`--enten-icon-app-tile`); a dark icon
 * on a light page (`theme="dark"`) falls back to a fixed charcoal. The fallbacks inside are Enten's default dark values.
 */
const APP_TILE = "color-mix(in oklab, var(--foreground, #ede6d6) 8%, var(--background, #12110e))";
const APP_TILE_VAR = "--enten-icon-app-tile";
const FIXED_DARK_TILE = "#242320";

const TOKENS = {
	// Tile: base colour and the lighter / darker pulp for its clouds and grain.
	paper: { light: "#f1e8d4", dark: `var(${APP_TILE_VAR}, ${FIXED_DARK_TILE})` },
	paperLight: { light: "#fbf6ea", dark: "color-mix(in oklab, var(--enten-icon-paper) 88%, #fff)" },
	paperDark: { light: "#b9a986", dark: "color-mix(in oklab, var(--enten-icon-paper) 65%, #000)" },
	// Pale pigment on the black koi: its eye and gill. Washi in both themes, so it never turns into the tile colour.
	washi: { light: "#f1e8d4", dark: "#e9e1cd" },

	// Black koi.
	sumi: { light: "#191816", dark: "#08080b" },
	/** Lifted ink for the mottling inside the black koi. */
	sumiStreak: { light: "#43403b", dark: "#2b2c38" },
	/** Moonlit rim along the black koi's edge. Same as the ink in light (invisible), pale in dark. */
	inkRim: { light: "#191816", dark: "#b4bad2" },
	inkRimOpacity: { light: "0", dark: "0.55" },

	// Red koi.
	vermilion: { light: "#d23a1f", dark: "#ee4b2c" },
	/** Pooled, darker vermilion where the wash dries at its edge. */
	vermilionEdge: { light: "#9e261a", dark: "#b73521" },
	vermilionStreak: { light: "#b32d18", dark: "#cc3a22" },
	vermilionLight: { light: "#e2563a", dark: "#f87556" },
	/** Gill of the red koi. */
	oxblood: { light: "#4d0a08", dark: "#3a0806" },

	// Koi markings: white patches (kohaku on the red koi, showa on the black), and the pectoral fins laid over the bodies.
	koiWhite: { light: "#f6edd9", dark: "#ebe3cf" },
	koiFinBlack: { light: "#cfcbc4", dark: "#b9c0dc" },
	koiFinRed: { light: "#ef7f5d", dark: "#ff9672" },

	// Fins: a translucent wash for the black koi (grey ink; lifted to a cool grey in dark), vermilion for the red.
	finInk: { light: "#383840", dark: "#7f86a2" },
	/** The glyph's black fin is solid: ink in light, a cool grey in dark so it does not vanish into the tile. */
	finInkSolid: { light: "#191816", dark: "#5d6480" },
	finInkEdge: { light: "#0e0d10", dark: "#c6cbe0" },
	finRed: { light: "#d23a1f", dark: "#ee4b2c" },
	finRedEdge: { light: "#8c1f14", dark: "#b73521" },

	// Magatsumi.
	/** Blade steel: spine side, flat, and edge. */
	steelDark: { light: "#b9bdc6", dark: "#a8aebf" },
	steel: { light: "#dbdee3", dark: "#dfe3ea" },
	steelLight: { light: "#f3f4f6", dark: "#fafbff" },
	shinogi: { light: "#5a5c6b", dark: "#6a6e86" },
	/** The shinogi-ji: the flat between the back and the ridge, a shade darker than the polished hira. */
	steelJi: { light: "#a3a8b4", dark: "#9399ad" },
	/** The thin dark line down the back (mune), and the white haze (nioi) along the hamon. */
	mune: { light: "#3b3e4a", dark: "#2c2e3b" },
	nioi: { light: "#ffffff", dark: "#ffffff" },
	/** Handle wrap and pommel ring: ink in light, lifted so it still reads on the dark tile. */
	tsuka: { light: "#191816", dark: "#3b3d52" },
	/** The cords of the ito over the dark wrap: the cord body and the thin highlight along it. */
	ito: { light: "#2b2931", dark: "#5b6080" },
	itoHighlight: { light: "#4b4953", dark: "#8c92b4" },
	wrapDiamond: { light: "#f2ebd9", dark: "#efe6cf" },
	/** Magatsumi's frosted hamon band and the fine toothed line that bounds it. */
	hamonFrost: { light: "#fbfcfd", dark: "#ffffff" },
	hamonEdge: { light: "#8b91a0", dark: "#99a0b6" },
	/** Polished gold of the chrysanthemum tsuba: highlight, body and the shadow in its grooves. */
	goldLight: { light: "#fbe08a", dark: "#ffe797" },
	gold: { light: "#d8a630", dark: "#e9b93f" },
	goldDeep: { light: "#86560f", dark: "#9c6815" },
	/** Silver habaki and kashira. */
	silverLight: { light: "#f4f5f8", dark: "#fafbfd" },
	silver: { light: "#c4c8d0", dark: "#cdd1da" },
	silverDeep: { light: "#676b78", dark: "#7a7f91" },

	// Enten (the `breakLoop` blade). Matte black steel with a faint sheen; at night a pale rim keeps its silhouette on the
	// dark tile (the ink outline alone would vanish into it).
	entenSteel: { light: "#1b1a1f", dark: "#0d0c11" },
	entenSheen: { light: "#4b4b57", dark: "#3f4253" },
	/** Polished lacquer black of the hira, the deeper black of the shinogi-ji, and the sharp specular streak. */
	entenLacquer: { light: "#33333e", dark: "#2a2b37" },
	entenJi: { light: "#0b0a0e", dark: "#050407" },
	entenSpecular: { light: "#f4f5f9", dark: "#ffffff" },
	entenRim: { light: "#191816", dark: "#aab1cd" },
	entenRimOpacity: { light: "0", dark: "0.85" },
	entenHamon: { light: "#f6f7f9", dark: "#eff2f8" },
	entenHamonMist: { light: "#bfc4cf", dark: "#b6bdd1" },
	/** Antique bronze tsuba: plate, raised relief / rim highlight, and the deep patina in the recesses. */
	bronze: { light: "#6b4d22", dark: "#7f5f2c" },
	bronzeLight: { light: "#dcb46a", dark: "#e6c077" },
	bronzeDeep: { light: "#3d2a10", dark: "#2b1d0a" },
	brass: { light: "#c49d43", dark: "#d7b155" },

	// The break loop's arrivals: Enten rises from the abyss (an ink vortex, lifted to indigo at night) with three goldfish
	// (Kuro, Aka, Nishiki); Magatsumi returns in a red-and-black surge of calamity.
	abyss: { light: "#141318", dark: "#2c3150" },
	abyssRim: { light: "#3a3846", dark: "#8f99c7" },
	goldfishNishiki: { light: "#fbf6ea", dark: "#f1e9d6" },
	calamity: { light: "#b0141c", dark: "#f03a3f" },
	calamityInk: { light: "#120607", dark: "#1c0a0c" },
	spark: { light: "#fffdf4", dark: "#ffffff" },

	// Click effects: the ripple is a dark ring with a pale ring inside it (swapped in dark), plus vermilion droplets.
	ringInk: { light: "#141216", dark: "#e8e1cd" },
	ringHighlight: { light: "#f6eedb", dark: "#14151c" },
	drop: { light: "#d23a1f", dark: "#ee4b2c" },

	// Ukiyo-e entrance (only drawn while it plays). The keyblock line is a Prussian-and-indigo mix, as in the Great Wave;
	// at night the blues deepen but stay saturated, the keyline turns moonlit (a pale indigo, or the outlines would vanish into
	// the dark tile), and the foam and clouds turn to moonlit washi and dusk mauve.
	keyblock: { light: "#1b2a4e", dark: "#7f95c4" },
	prussian: { light: "#1f4f95", dark: "#2a5fae" },
	prussianDeep: { light: "#173866", dark: "#163566" },
	prussianLight: { light: "#79a3cf", dark: "#5b86bd" },
	foam: { light: "#f7f1e3", dark: "#e4dcc8" },
	sky: { light: "#2b5b9c", dark: "#3a6cb8" },
	cloud: { light: "#efd8c3", dark: "#4f4a62" },
	cloudShade: { light: "#e2bca2", dark: "#3f3a52" },
	seal: { light: "#c2321f", dark: "#e2462b" },

	// The ukiyo-e look (`variant="ukiyoe"`): the print's paper (a deep indigo night print in dark) with the block's
	// woodgrain, and the flat sumi and fin blocks of the koi.
	printPaper: { light: "#f0e5cc", dark: "#141b2f" },
	printGrain: { light: "#b49d72", dark: "#3a4870" },
	printSumi: { light: "#1a1b24", dark: "#0b0d17" },
	printFin: { light: "#3b4054", dark: "#5d6888" },

	// The swords in the ukiyo-e look: flat colour blocks inside the keyline (no gradients, no sheen).
	printSteel: { light: "#d9dee4", dark: "#c3cbdb" },
	printSteelShade: { light: "#9fadc0", dark: "#8794b0" },
	printSilver: { light: "#c8cdd5", dark: "#b7bfd0" },
	printGold: { light: "#e2a937", dark: "#e8b545" },
	printBronze: { light: "#8a5f2a", dark: "#946a33" },
	printTsuka: { light: "#1b2034", dark: "#2b3350" },
	printEnten: { light: "#232634", dark: "#151826" },
	printEntenShade: { light: "#11131d", dark: "#090b14" },
	sealInk: { light: "#f7efdc", dark: "#f3e8d0" },
} as const satisfies Record<string, ThemeColor>;

type TokenName = keyof typeof TOKENS;

const toVarName = (name: string): string => `--enten-icon-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** `var(--enten-icon-<name>, <light value>)` for every token. Use these wherever a colour is needed. */
export const PALETTE = Object.fromEntries(Object.entries(TOKENS).map(([name, { light }]) => [name, `var(${toVarName(name)}, ${light})`])) as Record<
	TokenName,
	string
>;

const declarations = (theme: "light" | "dark"): string =>
	Object.entries(TOKENS)
		.map(([name, colors]) => `\t${toVarName(name)}: ${colors[theme]};`)
		.join("\n");

/**
 * The stylesheet that gives the variables their values. Selectors, in order of precedence:
 * - `.enten-icon` light (default);
 * - `.dark .enten-icon`: Enten's own switch (`<html class="dark">`, the same one Tailwind's `dark:` variant uses);
 * - `data-enten-theme="dark"|"light"`: the component's `theme` prop forcing one theme;
 * - `data-enten-theme="system"`: follows the operating system instead of the app.
 */
export function toThemeCss(): string {
	return `/* Generated from art/palette.ts (toThemeCss). Edit the colours there. */
.enten-icon {
${declarations("light")}
}

.dark .enten-icon {
	${APP_TILE_VAR}: ${APP_TILE};
}

.dark .enten-icon,
.enten-icon[data-enten-theme="dark"] {
${declarations("dark")}
}

.enten-icon[data-enten-theme="light"] {
${declarations("light")}
}

@media (prefers-color-scheme: dark) {
	.enten-icon[data-enten-theme="system"] {
${declarations("dark").replace(/^\t/gm, "\t\t")}
	}
}
`;
}
