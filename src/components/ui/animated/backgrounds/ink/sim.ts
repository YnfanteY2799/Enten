import { createStrokeJob, type PaintingId, type StrokeJob, type StrokeResult } from "./paintings/index.ts";
import { SEGMENT_STRIDE } from "./paintings/strokes.ts";

export type InkColor = readonly [number, number, number];

export type InkRuntimeConfig = {
	colors: ReadonlyArray<InkColor>;
	burstOnMount: boolean;
	interactive: boolean;
	ambientEvery: number;
	dissipation: number;
	/** Screens to paint, in order. Empty keeps the plain dye field. */
	paintings: ReadonlyArray<PaintingId>;
	/** Seconds each painting gets: draw, hold, then the next one paints over it. */
	paintEvery: number;
	/** Stop the gallery clock. The fluid keeps moving. */
	paused: boolean;
	/** How strongly pointer strokes stir and tint a painting, 0..1. */
	paintingInk: number;
	/** Darkening laid over the paintings so copy above them stays readable, 0..1. */
	backdrop: number;
	/** Colour of the backdrop. */
	backdropColor: InkColor;
	/** How the old painting gives way to the next: currents flood it, or the Splash-style spiral wash erases it. */
	transition: "flood" | "erase";
	/** Seconds after mount before the first painting starts. */
	paintDelay: number;
	/** Seconds of cursor movement over a painting before it is washed away. `0` disables it. */
	clearAfterMove: number;
	onPaintingChange?: (id: PaintingId, index: number) => void;
};

const STEP = 1 / 60;
const VORTICITY = 8;
const POINTER_FORCE = 14;
const DYE_LONG_EDGE = 300;
/** Dye resolution while painting: the brush lays real detail into the fluid's own dye field. */
const PAINT_DYE_LONG_EDGE = 1280;
const PRESSURE_ITERS = 10;
const STROKE_GAP_MS = 160;
const POINTER_SIGMA = 0.055;
const POINTER_AMOUNT = 0.55;
const VELOCITY_DECAY = 0.85;
const DYE_DECAY_SCALE = 0.32;
const PLAN_LONG_EDGE = 1600;
const PAINT_BUDGET_MS = 6;
const DRAW_SHARE = 0.45;
const DRAW_MAX_SECONDS = 10;
/** Seconds wet paint takes to dry and stop moving with the fluid. */
const DRY_SECONDS = 1.4;
/** How hard a loaded brush pushes the water along its stroke. */
const BRUSH_FORCE = 0.1;
/** Seconds the old screen swirls and washes out when the next one starts. */
const FLOOD_SECONDS = 1.8;
/** Of the flood, how long the old paint keeps washing out before new strokes land. */
const WASH_SECONDS = 0.8;
/** Length of the Splash-style erase between paintings. */
const ERASE_SECONDS = 1.8;
/** Dye fade while the erase wash swirls, per second. */
const ERASE_FADE = 2.4;
/** Length of the cursor-triggered clean: the painting is re-wetted, swirled and fades away. */
const CLEAN_SECONDS = 2.2;
/** Cursor movement counts as ongoing while the last move is at most this old. */
const MOVE_GRACE = 0.6;
/** A pause longer than this ends the movement streak; shorter pauses (turning back) keep it. */
const MOVE_RESET = 1.2;
/** Pointer travel, in canvas heights, below which a move is treated as jitter. */
const MOVE_JITTER = 0.0015;
/** Seconds the backdrop takes to fade in when a painting starts. */
const BACKDROP_IN = 1.5;

const NOISE = `
float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash(i);
	float b = hash(i + vec2(1.0, 0.0));
	float c = hash(i + vec2(0.0, 1.0));
	float d = hash(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
	float s = 0.0;
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		s += a * vnoise(p);
		p *= 2.03;
		a *= 0.5;
	}
	return s / 0.9375;
}`;

const VERT = `#version 300 es
layout(location = 0) in vec2 a_pos;
out vec2 v_uv;
void main() {
	v_uv = a_pos * 0.5 + 0.5;
	gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const SPLAT = `#version 300 es
precision highp float;
uniform sampler2D u_target;
uniform vec2 u_point;
uniform vec4 u_color;
uniform float u_sigma;
uniform float u_aspect;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 p = v_uv - u_point;
	p.x *= u_aspect;
	float g = exp(-dot(p, p) / max(u_sigma * u_sigma, 1e-6));
	fragColor = texture(u_target, v_uv) + u_color * g;
}`;

const ADVECT = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform sampler2D u_source;
uniform float u_dt;
uniform float u_fade;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 vel = texture(u_velocity, v_uv).xy;
	vec2 coord = clamp(v_uv - vel * u_dt, vec2(0.0), vec2(1.0));
	fragColor = clamp(texture(u_source, coord) * u_fade, vec4(-4.0), vec4(4.0));
}`;

const CURL = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	float L = texture(u_velocity, v_uv - vec2(u_texel.x, 0.0)).y;
	float R = texture(u_velocity, v_uv + vec2(u_texel.x, 0.0)).y;
	float B = texture(u_velocity, v_uv - vec2(0.0, u_texel.y)).x;
	float T = texture(u_velocity, v_uv + vec2(0.0, u_texel.y)).x;
	fragColor = vec4((R - L - T + B) * 0.5, 0.0, 0.0, 1.0);
}`;

const VORT = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform sampler2D u_curl;
uniform vec2 u_texel;
uniform float u_dt;
uniform float u_scale;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	float L = texture(u_curl, v_uv - vec2(u_texel.x, 0.0)).x;
	float R = texture(u_curl, v_uv + vec2(u_texel.x, 0.0)).x;
	float B = texture(u_curl, v_uv - vec2(0.0, u_texel.y)).x;
	float T = texture(u_curl, v_uv + vec2(0.0, u_texel.y)).x;
	vec2 grad = 0.5 * vec2(R - L, T - B);
	float mag = max(length(grad), 1e-5);
	vec2 force = u_scale * texture(u_curl, v_uv).x * vec2(grad.y, -grad.x) / mag;
	vec2 vel = texture(u_velocity, v_uv).xy + force * u_dt;
	fragColor = vec4(clamp(vel, vec2(-2.0), vec2(2.0)), 0.0, 1.0);
}`;

const DIVERGENCE = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 uvL = v_uv - vec2(u_texel.x, 0.0);
	vec2 uvR = v_uv + vec2(u_texel.x, 0.0);
	vec2 uvB = v_uv - vec2(0.0, u_texel.y);
	vec2 uvT = v_uv + vec2(0.0, u_texel.y);
	vec2 c = texture(u_velocity, v_uv).xy;
	float L = texture(u_velocity, uvL).x;
	float R = texture(u_velocity, uvR).x;
	float B = texture(u_velocity, uvB).y;
	float T = texture(u_velocity, uvT).y;
	if (uvL.x < 0.0) L = -c.x;
	if (uvR.x > 1.0) R = -c.x;
	if (uvB.y < 0.0) B = -c.y;
	if (uvT.y > 1.0) T = -c.y;
	fragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`;

const PRESSURE = `#version 300 es
precision highp float;
uniform sampler2D u_pressure;
uniform sampler2D u_divergence;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	float L = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
	float R = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
	float B = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
	float T = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
	float div = texture(u_divergence, v_uv).x;
	fragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}`;

const GRADIENT = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform sampler2D u_pressure;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	float L = texture(u_pressure, v_uv - vec2(u_texel.x, 0.0)).x;
	float R = texture(u_pressure, v_uv + vec2(u_texel.x, 0.0)).x;
	float B = texture(u_pressure, v_uv - vec2(0.0, u_texel.y)).x;
	float T = texture(u_pressure, v_uv + vec2(0.0, u_texel.y)).x;
	vec2 vel = texture(u_velocity, v_uv).xy - vec2(R - L, T - B);
	fragColor = vec4(clamp(vel, vec2(-2.0), vec2(2.0)), 0.0, 1.0);
}`;

const PAPER = `
float fibre(vec2 p) {
	return 0.5 * vnoise(p * vec2(230.0, 36.0)) + 0.5 * vnoise(p.yx * vec2(190.0, 30.0) + 7.3);
}`;

// One brush segment per instance: a capsule from p0 to p1 whose radius swells and tapers with pressure.
const BRUSH_VERT = `#version 300 es
layout(location = 0) in vec2 a_pos;
// Matches SEGMENT_STRIDE: x0 y0 x1 y1 | r0 r1 red green | blue t wet seed.
layout(location = 1) in vec4 a_seg;
layout(location = 2) in vec4 a_a;
layout(location = 3) in vec4 a_b;
uniform float u_aspect;
out vec2 v_p;
flat out vec4 v_seg;
flat out vec4 v_shape;
flat out vec3 v_col;
void main() {
	vec2 p0 = vec2(a_seg.x * u_aspect, a_seg.y);
	vec2 p1 = vec2(a_seg.z * u_aspect, a_seg.w);
	float r = max(a_a.x, a_a.y) + 0.003;
	vec2 d = p1 - p0;
	float len = length(d);
	vec2 dir = len > 1e-6 ? d / len : vec2(1.0, 0.0);
	vec2 nrm = vec2(-dir.y, dir.x);
	vec2 p = (p0 + p1) * 0.5 + dir * a_pos.x * (len * 0.5 + r) + nrm * a_pos.y * r;
	v_p = p;
	v_seg = vec4(p0, p1);
	v_shape = vec4(a_a.xy, a_b.z, a_b.w);
	v_col = vec3(a_a.zw, a_b.x);
	gl_Position = vec4(p.x / u_aspect * 2.0 - 1.0, p.y * 2.0 - 1.0, 0.0, 1.0);
}`;

// The brush tip: soft-edged when loaded with water, bristle-streaked and broken when drier.
// Mode 0 lays pigment into the dye, 1 wets the paper, 2 pushes the water along the stroke.
const BRUSH = `#version 300 es
precision highp float;
uniform int u_mode;
uniform float u_aspect;
uniform float u_force;
in vec2 v_p;
flat in vec4 v_seg;
flat in vec4 v_shape;
flat in vec3 v_col;
out vec4 fragColor;
${NOISE}
void main() {
	vec2 p0 = v_seg.xy;
	vec2 d = v_seg.zw - p0;
	float dd = max(dot(d, d), 1e-10);
	float u = clamp(dot(v_p - p0, d) / dd, 0.0, 1.0);
	vec2 q = v_p - (p0 + d * u);
	float r = mix(v_shape.x, v_shape.y, u);
	float wet = v_shape.z;
	float soft = max(0.0012, r * mix(0.18, 0.5, wet));
	float a = 1.0 - smoothstep(r - soft, r + soft * 0.4, length(q));
	vec2 dir = dot(d, d) > 1e-10 ? normalize(d) : vec2(1.0, 0.0);
	float across = dot(q, vec2(-dir.y, dir.x)) / max(r, 1e-4);
	float along = dot(v_p, dir) / max(r, 1e-4);
	float hair = vnoise(vec2(across * 4.5 + v_shape.w * 91.0, along * 0.3));
	a *= mix(1.0, smoothstep(0.12, 0.5, hair), (1.0 - wet) * 0.6 * smoothstep(0.003, 0.012, r));
	if (a <= 0.003) discard;
	if (u_mode == 0) {
		fragColor = vec4(v_col, a * mix(1.0, 0.9, wet));
	} else if (u_mode == 1) {
		fragColor = vec4(a * wet, 0.0, 0.0, 1.0);
	} else {
		fragColor = vec4(vec2(dir.x / u_aspect, dir.y) * u_force * a * wet * wet, 0.0, 0.0);
	}
}`;

// Painted dye: wet pigment is carried by the flow and bleeds along the paper fibre; dry pigment holds.
const ADVECT_PAINT = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform sampler2D u_source;
uniform sampler2D u_wet;
uniform vec2 u_texel;
uniform vec2 u_aspect;
uniform float u_dt;
uniform float u_wash;
uniform float u_fade;
in vec2 v_uv;
out vec4 fragColor;
${NOISE}
${PAPER}
void main() {
	float wet = clamp(texture(u_wet, v_uv).r, 0.0, 1.0);
	vec2 vel = texture(u_velocity, v_uv).xy;
	vec2 coord = clamp(v_uv - vel * u_dt * wet * wet, vec2(0.0), vec2(1.0));
	vec4 c = texture(u_source, coord);
	if (wet > 0.02) {
		float f = fibre(v_uv * u_aspect);
		vec2 o = u_texel * (0.6 + 1.8 * f);
		vec4 n = texture(u_source, coord + vec2(o.x, 0.0)) + texture(u_source, coord - vec2(o.x, 0.0));
		n += texture(u_source, coord + vec2(0.0, o.y)) + texture(u_source, coord - vec2(0.0, o.y));
		c = mix(c, n * 0.25, wet * 0.1);
	}
	// While the next screen floods in, soaked paint washes out of the paper.
	// The cursor-triggered clean fades dry and wet paint alike (u_fade), on top of the wet wash-out.
	fragColor = c * mix(1.0, u_wash, wet) * u_fade;
}`;

// Paper water: carried with the flow and drying out.
const WET = `#version 300 es
precision highp float;
uniform sampler2D u_velocity;
uniform sampler2D u_wet;
uniform float u_dt;
uniform float u_decay;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 vel = texture(u_velocity, v_uv).xy;
	float w = texture(u_wet, clamp(v_uv - vel * u_dt, vec2(0.0), vec2(1.0))).r;
	fragColor = vec4(clamp(w, 0.0, 1.0) * u_decay, 0.0, 0.0, 1.0);
}`;

const DISPLAY = `#version 300 es
precision highp float;
uniform sampler2D u_dye;
uniform sampler2D u_velocity;
uniform sampler2D u_wet;
uniform vec2 u_texel;
uniform vec2 u_aspect;
uniform float u_paint;
uniform float u_time;
uniform float u_backdrop;
uniform vec3 u_backdropColor;
uniform float u_show;
in vec2 v_uv;
out vec4 fragColor;
${NOISE}
${PAPER}
void main() {
	if (u_paint < 0.5) {
		vec2 px = u_texel * 1.6;
		vec3 c = texture(u_dye, v_uv).rgb * 0.36;
		c += texture(u_dye, v_uv + vec2(px.x, 0.0)).rgb * 0.16;
		c += texture(u_dye, v_uv - vec2(px.x, 0.0)).rgb * 0.16;
		c += texture(u_dye, v_uv + vec2(0.0, px.y)).rgb * 0.16;
		c += texture(u_dye, v_uv - vec2(0.0, px.y)).rgb * 0.16;
		c = max(c, vec3(0.0));
		vec3 tone = c / (vec3(1.0) + c * 0.45);
		float luma = max(tone.r, max(tone.g, tone.b));
		fragColor = vec4(tone, clamp(luma * 1.2, 0.0, 0.92));
		return;
	}
	// The painting is the dye itself: premultiplied pigment, coverage in alpha.
	vec2 vel = texture(u_velocity, v_uv).xy;
	float wet = clamp(texture(u_wet, v_uv).r, 0.0, 1.0);
	vec4 dye = texture(u_dye, clamp(v_uv - vel * 0.003, vec2(0.0), vec2(1.0)));
	float a = clamp(dye.a, 0.0, 1.0);
	vec3 col = dye.a > 1e-4 ? dye.rgb / dye.a : vec3(0.0);
	vec2 p = v_uv * u_aspect;
	float f = fibre(p);
	// Wet ink reads darker with a faint sheen on the fibre; dry pigment settles into the grain.
	col *= 1.0 - 0.14 * wet;
	col += wet * pow(f, 6.0) * 0.05;
	col *= 1.0 - 0.05 * smoothstep(0.55, 0.9, vnoise(p * 340.0) * 0.6 + f * 0.5) * (1.0 - dot(col, vec3(0.33)));
	float n = fbm(p * 9.0);
	float gold = smoothstep(0.08, 0.2, col.r - col.b) * smoothstep(0.55, 0.75, col.r);
	float glint = pow(0.5 + 0.5 * sin(u_time * 0.45 + (v_uv.x * u_aspect.x * 3.0 + v_uv.y * 2.0) * 3.0 + n * 5.0), 12.0);
	col += gold * glint * 0.07 * (1.0 - wet) * vec3(1.0, 0.86, 0.55);
	col *= 0.97 + 0.06 * fbm(p * 52.0);
	// Backdrop: darken the painting so copy above it stays readable, a little stronger behind centred content.
	float r = length((v_uv - 0.5) * vec2(min(u_aspect.x / max(u_aspect.y, 1e-3), 1.6), 1.0)) / 0.9;
	float shade = clamp(u_backdrop, 0.0, 1.0) * mix(1.18, 0.8, smoothstep(0.0, 1.0, r));
	col = mix(col, u_backdropColor, clamp(shade, 0.0, 1.0) * a);
	// The cursor-triggered clean fades the whole painting out to the page behind it.
	fragColor = vec4(clamp(col, 0.0, 1.0), a) * u_show;
}`;

type Splat = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
	g: number;
	b: number;
	sigma: number;
	/** Water a splat adds to the paper while a painting is up (pointer strokes re-wet the paint). */
	wet: number;
	/** Coverage a scripted splat lays while a painting is up, so its dye shows as opaque ink. */
	cover?: number;
};

type Tex = { tex: WebGLTexture; fbo: WebGLFramebuffer };

type Pair = {
	read: Tex;
	write: Tex;
	w: number;
	h: number;
	swap: () => void;
};

type Locs = Record<string, WebGLUniformLocation | null>;

export type InkHandle = {
	/** Break the current stroke so the next `drawTo` starts a new dab. */
	lift: () => void;
	/** Wipe dye and velocity fields clean (after an erase fade). */
	clear: () => void;
	/** Dye splat in UV space (0..1, y up from the bottom). */
	splat: (x: number, y: number, color: InkColor, opts?: { sigma?: number; amount?: number; vx?: number; vy?: number }) => void;
	/** Continue a stroke to UV (0..1, y up). Lifts first when there is no previous point. */
	drawTo: (x: number, y: number, color: InkColor) => void;
	destroy: () => void;
};

function clamp01(n: number): number {
	return Math.min(1, Math.max(0, n));
}

function shader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
	const sh = gl.createShader(type);
	if (!sh) return null;
	gl.shaderSource(sh, source);
	gl.compileShader(sh);
	if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
	console.error(gl.getShaderInfoLog(sh));
	gl.deleteShader(sh);
	return null;
}

function makeProgram(gl: WebGL2RenderingContext, frag: string, vert = VERT): WebGLProgram | null {
	const vs = shader(gl, gl.VERTEX_SHADER, vert);
	const fs = shader(gl, gl.FRAGMENT_SHADER, frag);
	if (!vs || !fs) return null;
	const prog = gl.createProgram();
	if (!prog) return null;
	gl.attachShader(prog, vs);
	gl.attachShader(prog, fs);
	gl.linkProgram(prog);
	gl.deleteShader(vs);
	gl.deleteShader(fs);
	if (gl.getProgramParameter(prog, gl.LINK_STATUS)) return prog;
	console.error(gl.getProgramInfoLog(prog));
	gl.deleteProgram(prog);
	return null;
}

function locs(gl: WebGL2RenderingContext, prog: WebGLProgram, names: ReadonlyArray<string>): Locs {
	const out: Locs = {};
	for (const name of names) out[name] = gl.getUniformLocation(prog, name);
	return out;
}

function floatTargets(gl: WebGL2RenderingContext): boolean {
	if (!gl.getExtension("EXT_color_buffer_float")) return false;
	const tex = gl.createTexture();
	const fbo = gl.createFramebuffer();
	if (!tex || !fbo) return false;
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
	gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
	gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
	const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
	gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	gl.deleteTexture(tex);
	gl.deleteFramebuffer(fbo);
	return ok;
}

/**
 * Stable-fluids dye on the canvas. Pointer splats and the fade rate come from `getConfig` each step.
 * With paintings on, a brush replays each screen's planned strokes into this same fluid: every stroke
 * lays pigment into the dye, wets the paper and pushes the water, so the picture is painted by the fluid.
 * Returns a handle with the dispose function and the scripted-stroke API (`splat`, `drawTo`, `lift`, `clear`),
 * or null when float render targets are missing.
 */
export function mountInk(canvas: HTMLCanvasElement, getConfig: () => InkRuntimeConfig): (InkHandle & { dispose: () => void }) | null {
	const context = canvas.getContext("webgl2", {
		alpha: true,
		antialias: false,
		depth: false,
		stencil: false,
		premultipliedAlpha: false,
		powerPreference: "high-performance",
	});
	if (!context || !floatTargets(context)) return null;
	// Fresh binding so closures keep the narrowed context. Control-flow narrowing does not.
	const gl = context;

	function bindProgram(prog: WebGLProgram): void {
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGLRenderingContext.useProgram is not a React hook
		gl.useProgram(prog);
	}

	const splatProg = makeProgram(gl, SPLAT);
	const advectProg = makeProgram(gl, ADVECT);
	const curlProg = makeProgram(gl, CURL);
	const vortProg = makeProgram(gl, VORT);
	const divProg = makeProgram(gl, DIVERGENCE);
	const pressureProg = makeProgram(gl, PRESSURE);
	const gradientProg = makeProgram(gl, GRADIENT);
	const displayProg = makeProgram(gl, DISPLAY);
	const paintAdvectProg = makeProgram(gl, ADVECT_PAINT);
	const wetProg = makeProgram(gl, WET);
	const brushProg = makeProgram(gl, BRUSH, BRUSH_VERT);
	const programs = [splatProg, advectProg, curlProg, vortProg, divProg, pressureProg, gradientProg, displayProg, paintAdvectProg, wetProg, brushProg];
	if (
		!splatProg ||
		!advectProg ||
		!curlProg ||
		!vortProg ||
		!divProg ||
		!pressureProg ||
		!gradientProg ||
		!displayProg ||
		!paintAdvectProg ||
		!wetProg ||
		!brushProg
	) {
		for (const prog of programs) if (prog) gl.deleteProgram(prog);
		return null;
	}
	// Same as `gl` above: closures do not keep the narrowed program types.
	const linked = {
		splat: splatProg,
		advect: advectProg,
		curl: curlProg,
		vort: vortProg,
		div: divProg,
		pressure: pressureProg,
		gradient: gradientProg,
		display: displayProg,
		paintAdvect: paintAdvectProg,
		wet: wetProg,
		brush: brushProg,
	};

	const splatLoc = locs(gl, splatProg, ["u_target", "u_point", "u_color", "u_sigma", "u_aspect"]);
	const advectLoc = locs(gl, advectProg, ["u_velocity", "u_source", "u_dt", "u_fade"]);
	const curlLoc = locs(gl, curlProg, ["u_velocity", "u_texel"]);
	const vortLoc = locs(gl, vortProg, ["u_velocity", "u_curl", "u_texel", "u_dt", "u_scale"]);
	const divLoc = locs(gl, divProg, ["u_velocity", "u_texel"]);
	const pressureLoc = locs(gl, pressureProg, ["u_pressure", "u_divergence", "u_texel"]);
	const gradientLoc = locs(gl, gradientProg, ["u_velocity", "u_pressure", "u_texel"]);
	const displayLoc = locs(gl, displayProg, [
		"u_dye",
		"u_velocity",
		"u_wet",
		"u_texel",
		"u_aspect",
		"u_paint",
		"u_time",
		"u_backdrop",
		"u_backdropColor",
		"u_show",
	]);
	const paintAdvectLoc = locs(gl, paintAdvectProg, ["u_velocity", "u_source", "u_wet", "u_texel", "u_aspect", "u_dt", "u_wash", "u_fade"]);
	const wetLoc = locs(gl, wetProg, ["u_velocity", "u_wet", "u_dt", "u_decay"]);
	const brushLoc = locs(gl, brushProg, ["u_mode", "u_aspect", "u_force"]);

	const quad = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.disable(gl.BLEND);

	// Brush strokes live in their own vertex array: the quad corner per vertex, one segment per instance.
	const brushVao = gl.createVertexArray();
	const strokeBuf = gl.createBuffer();

	const owned: Array<Tex> = [];
	let velocity: Pair | null = null;
	let dye: Pair | null = null;
	let pressure: Pair | null = null;
	let wetPair: Pair | null = null;
	let curlTex: Tex | null = null;
	let divTex: Tex | null = null;
	let painting = false;
	// Scripted strokes from the handle keep their own last point, so the pointer never breaks them.
	let scriptX = Number.NaN;
	let scriptY = Number.NaN;
	let sinceMount = 0;
	let erase = 0;
	/** Seconds left of the cursor-triggered clean, 0 when not cleaning. */
	let clean = 0;
	/** Seconds of sustained cursor movement over the current painting. */
	let moveActive = 0;
	/** Seconds since the cursor last moved. */
	let sinceMove = 99;
	/** Seconds left of the plain-Ink wait after a clean. */
	let rest = 0;
	/** True while the gallery waits in plain Ink after a clean. */
	let resting = false;
	/** Painting display weight: 1 while a painting shows, easing to 0 as a clean ends. */
	let paintMix = 1;
	/** Backdrop ease-in, 0..1. */
	let backdropIn = 1;
	const queue: Array<Splat> = [];
	let dead = false;
	let inView = true;
	let raf = 0;
	let last = performance.now();
	let acc = 0;
	let idle = 0;
	let ambientSlot = 0;
	let colorSlot = -1;
	let prevX = Number.NaN;
	let prevY = Number.NaN;
	let lastMoveAt = 0;

	// Gallery: the plan being painted, the next one being planned off-screen, and the brush's place in it.
	let current: StrokeResult | null = null;
	let ready: { result: StrokeResult; slot: number } | null = null;
	let job: { job: StrokeJob; slot: number; refresh: boolean } | null = null;
	let listKey = "";
	let slot = -1;
	let clock = 0;
	let time = 0;
	let cursor = 0;
	let flood = 0;

	function makeTex(w: number, h: number): Tex | null {
		const tex = gl?.createTexture() ?? null;
		const fbo = gl?.createFramebuffer() ?? null;
		if (!gl || !tex || !fbo) return null;
		gl.bindTexture(gl.TEXTURE_2D, tex);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
		gl.viewport(0, 0, w, h);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		const slot = { tex, fbo };
		owned.push(slot);
		return slot;
	}

	function makePair(w: number, h: number): Pair | null {
		const a = makeTex(w, h);
		const b = makeTex(w, h);
		if (!a || !b) return null;
		const pair: Pair = {
			read: a,
			write: b,
			w,
			h,
			swap: () => {
				const next = pair.read;
				pair.read = pair.write;
				pair.write = next;
			},
		};
		return pair;
	}

	function dropOwned(): void {
		if (!gl) return;
		for (const slot of owned) {
			gl.deleteTexture(slot.tex);
			gl.deleteFramebuffer(slot.fbo);
		}
		owned.length = 0;
		velocity = null;
		dye = null;
		pressure = null;
		wetPair = null;
		curlTex = null;
		divTex = null;
	}

	function resize(): void {
		const rect = canvas.getBoundingClientRect();
		const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
		const cw = Math.max(1, Math.round(rect.width * dpr));
		const ch = Math.max(1, Math.round(rect.height * dpr));
		if (rect.width < 2 || rect.height < 2) return;
		if (canvas.width !== cw || canvas.height !== ch) {
			canvas.width = cw;
			canvas.height = ch;
		}
		const wantPaint = getConfig().paintings.length > 0;
		const scale = Math.min(1, (wantPaint ? PAINT_DYE_LONG_EDGE : DYE_LONG_EDGE) / Math.max(cw, ch));
		const dw = Math.max(32, Math.round(cw * scale));
		const dh = Math.max(32, Math.round(ch * scale));
		if (dye && dye.w === dw && dye.h === dh && painting === wantPaint) return;
		dropOwned();
		painting = wantPaint;
		const vw = Math.max(16, dw >> 1);
		const vh = Math.max(16, dh >> 1);
		velocity = makePair(vw, vh);
		dye = makePair(dw, dh);
		pressure = makePair(vw, vh);
		wetPair = makePair(vw, vh);
		curlTex = makeTex(vw, vh);
		divTex = makeTex(vw, vh);
		// Fresh dye is blank: lay back down, dry, every stroke already painted.
		if (painting && current && cursor > 0 && !resting) strokes(0, cursor, false);
	}

	/** Plan size: the canvas aspect, long edge capped. */
	function planSize(): [number, number] {
		const cw = Math.max(1, canvas.width);
		const ch = Math.max(1, canvas.height);
		const k = Math.min(1, PLAN_LONG_EDGE / Math.max(cw, ch));
		return [Math.max(16, Math.round(cw * k)), Math.max(16, Math.round(ch * k))];
	}

	function upload(result: StrokeResult): void {
		gl.bindBuffer(gl.ARRAY_BUFFER, strokeBuf);
		gl.bufferData(gl.ARRAY_BUFFER, result.plan.segments, gl.STATIC_DRAW);
	}

	/** Replay segments [from, to) of the current plan. `live` also wets the paper and pushes the water. */
	function strokes(from: number, to: number, live: boolean): void {
		if (!current || !dye || to <= from || !brushVao) return;
		const n = to - from;
		const stride = SEGMENT_STRIDE * 4;
		const offset = from * stride;
		gl.bindVertexArray(brushVao);
		gl.bindBuffer(gl.ARRAY_BUFFER, quad);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindBuffer(gl.ARRAY_BUFFER, strokeBuf);
		for (let i = 0; i < 3; i++) {
			gl.enableVertexAttribArray(i + 1);
			gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, stride, offset + i * 16);
			gl.vertexAttribDivisor(i + 1, 1);
		}
		bindProgram(linked.brush);
		gl.uniform1f(brushLoc.u_aspect ?? null, canvas.width / Math.max(1, canvas.height));
		gl.uniform1f(brushLoc.u_force ?? null, BRUSH_FORCE);
		gl.enable(gl.BLEND);
		// Pigment: each dab glazes over what is there (premultiplied colour, coverage in alpha).
		gl.blendEquation(gl.FUNC_ADD);
		gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.uniform1i(brushLoc.u_mode ?? null, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, dye.read.fbo);
		gl.viewport(0, 0, dye.w, dye.h);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
		if (live && wetPair && velocity) {
			// Water: the paper under the brush is as wet as the brush.
			gl.blendEquation(gl.MAX);
			gl.uniform1i(brushLoc.u_mode ?? null, 1);
			gl.bindFramebuffer(gl.FRAMEBUFFER, wetPair.read.fbo);
			gl.viewport(0, 0, wetPair.w, wetPair.h);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
			// Flow: the stroke drags the water along with it.
			gl.blendEquation(gl.FUNC_ADD);
			gl.blendFunc(gl.ONE, gl.ONE);
			gl.uniform1i(brushLoc.u_mode ?? null, 2);
			gl.bindFramebuffer(gl.FRAMEBUFFER, velocity.read.fbo);
			gl.viewport(0, 0, velocity.w, velocity.h);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
		}
		gl.disable(gl.BLEND);
		gl.blendEquation(gl.FUNC_ADD);
		gl.bindVertexArray(null);
	}

	function clearDye(): void {
		if (!dye) return;
		for (const t of [dye.read, dye.write]) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		}
	}

	function drawSeconds(): number {
		return Math.min(DRAW_MAX_SECONDS, Math.max(1.5, Math.max(2, getConfig().paintEvery) * DRAW_SHARE));
	}

	/** Start the next screen: its strokes go down over the old one, which floods and washes out. */
	function present(result: StrokeResult, next: number): void {
		erase = current && !resting && getConfig().transition === "erase" ? ERASE_SECONDS : 0;
		// Coming back from plain Ink after a clean: start the painting on a blank field.
		if (resting) {
			clearDye();
			clearPair(wetPair);
			backdropIn = 0;
		}
		resting = false;
		rest = 0;
		clean = 0;
		moveActive = 0;
		paintMix = 1;
		current = result;
		upload(result);
		slot = next;
		clock = 0;
		cursor = 0;
		flood = FLOOD_SECONDS;
		getConfig().onPaintingChange?.(result.id, next);
	}

	/** The old screen floods: scattered currents soak and stir it so the first washes of the next one dissolve it. */
	function floodStep(dt: number): void {
		if (erase > 0) {
			// Splash-style erase: a spiral wash swirls the old painting while its dye fades, then it is wiped clean.
			const k = 1 - erase / ERASE_SECONDS;
			erase -= dt;
			const angle = k * Math.PI * 4;
			const radius = 0.15 + k * 0.35;
			enqueue(
				0.5 + Math.cos(angle) * radius,
				0.5 + Math.sin(angle) * radius * 0.7,
				Math.cos(angle + 1.2) * 0.25,
				Math.sin(angle + 1.2) * 0.25,
				[0, 0, 0],
				0.18 + k * 0.2,
				0,
				0.9,
			);
			if (erase <= 0) clearDye();
			return;
		}
		if (flood <= 0) return;
		flood -= dt;
		if (Math.random() > 0.35) return;
		const angle = Math.random() * Math.PI * 2;
		const speed = 0.1 + Math.random() * 0.14;
		enqueue(
			0.08 + Math.random() * 0.84,
			0.08 + Math.random() * 0.84,
			Math.cos(angle) * speed,
			Math.sin(angle) * speed,
			[0, 0, 0],
			0.05 + Math.random() * 0.07,
			0,
			0.85,
		);
	}

	/** Cursor movement of about `clearAfterMove` seconds over a painting washes it away. */
	function startClean(): void {
		clean = CLEAN_SECONDS;
		moveActive = 0;
		flood = 0;
		erase = 0;
	}

	/** The clean: water soaks the painting, a spiral wash swirls it, and the paint fades out with its backdrop. */
	function cleanStep(dt: number): void {
		const k = 1 - clean / CLEAN_SECONDS;
		clean = Math.max(0, clean - dt);
		const angle = k * Math.PI * 5;
		const radius = 0.12 + k * 0.38;
		enqueue(
			0.5 + Math.cos(angle) * radius,
			0.5 + Math.sin(angle) * radius * 0.7,
			Math.cos(angle + 1.2) * 0.3,
			Math.sin(angle + 1.2) * 0.3,
			[0, 0, 0],
			0.2 + k * 0.2,
			0,
			1,
		);
		if (Math.random() < 0.6) {
			const a = Math.random() * Math.PI * 2;
			const speed = 0.1 + Math.random() * 0.14;
			enqueue(0.08 + Math.random() * 0.84, 0.08 + Math.random() * 0.84, Math.cos(a) * speed, Math.sin(a) * speed, [0, 0, 0], 0.08 + Math.random() * 0.08, 0, 1);
		}
		// The painting look gives way to plain Ink over the last part of the clean.
		paintMix = 1 - smoothstep01((k - 0.45) / 0.55);
		if (clean <= 0) {
			// Washed clean: plain Ink, and the gallery waits before the next painting in the rotation.
			const config = getConfig();
			current = null;
			cursor = 0;
			clearDye();
			clearPair(wetPair);
			resting = true;
			rest = config.paintDelay > 0 ? config.paintDelay : Math.max(2, config.paintEvery);
			paintMix = 0;
		}
	}

	function smoothstep01(x: number): number {
		const k = Math.min(1, Math.max(0, x));
		return k * k * (3 - 2 * k);
	}

	/** Track sustained cursor movement while a painting is showing. */
	function trackMove(dt: number): void {
		const config = getConfig();
		sinceMove += dt;
		if (!current || clean > 0 || config.clearAfterMove <= 0) {
			moveActive = 0;
			return;
		}
		if (sinceMove <= MOVE_GRACE) moveActive += dt;
		else if (sinceMove > MOVE_RESET) moveActive = Math.max(0, moveActive - dt * 2);
		if (moveActive >= config.clearAfterMove) startClean();
	}

	function gallery(dt: number): void {
		const config = getConfig();
		const list = config.paintings;
		const key = list.join(",");
		if (key !== listKey) {
			listKey = key;
			slot = -1;
			job = null;
			ready = null;
			current = null;
			cursor = 0;
			clearDye();
			resting = false;
			rest = 0;
			clean = 0;
		}
		if (list.length === 0) return;
		trackMove(dt);
		if (clean > 0) {
			cleanStep(dt);
			time += dt;
			return;
		}
		if (resting) {
			// Plain Ink while the restarted timer runs; the next painting is planned meanwhile.
			if (!config.paused) rest -= dt;
			time += dt;
			planStep();
			if (rest <= 0 && ready) {
				present(ready.result, ready.slot);
				ready = null;
			}
			return;
		}
		sinceMount += dt;
		if (!current && sinceMount < Math.max(0, config.paintDelay)) return;
		planStep();
		if (!config.paused) clock += dt;
		time += dt;
		const every = Math.max(2, config.paintEvery);
		if (ready && (!current || clock >= every)) {
			present(ready.result, ready.slot);
			ready = null;
		}
		floodStep(dt);
		if (!current) return;
		// The wash-out gets a head start before the first wash lands.
		const lead = getConfig().transition === "erase" && erase > 0 ? ERASE_SECONDS : WASH_SECONDS;
		const progress = Math.min(1, Math.max(0, clock - lead) / drawSeconds());
		const segs = current.plan.segments;
		let end = cursor;
		while (end < current.plan.count && (segs[end * SEGMENT_STRIDE + 9] ?? 2) <= progress) end++;
		strokes(cursor, end, true);
		cursor = end;
	}

	/** Background planning: keep the next painting (or a re-plan of the current one) ready. */
	function planStep(): void {
		const list = getConfig().paintings;
		if (list.length === 0) return;
		const [pw, ph] = planSize();
		const nextSlot = (slot + 1) % list.length;
		if (job && (job.job.width !== pw || job.job.height !== ph)) job = null;
		if (ready && (ready.result.width !== pw || ready.result.height !== ph)) ready = null;
		// The screen changed shape: re-plan the current painting for it, then lay down what was already painted.
		if (!job && current && Math.abs(current.width / current.height - pw / ph) > 0.02 && slot >= 0) {
			const id = list[slot];
			if (id) job = { job: createStrokeJob(id, pw, ph), slot, refresh: true };
		}
		if (!job && !ready) {
			const id = list[nextSlot];
			if (id) job = { job: createStrokeJob(id, pw, ph), slot: nextSlot, refresh: false };
		}
		if (job) {
			const result = job.job.step(PAINT_BUDGET_MS);
			if (result && job.refresh) {
				const done = current ? cursor / Math.max(1, current.plan.count) : 1;
				current = result;
				upload(result);
				clearDye();
				cursor = Math.round(done * result.plan.count);
				strokes(0, cursor, false);
				job = null;
			} else if (result) {
				ready = { result, slot: job.slot };
				job = null;
			}
		}
	}

	function bind(unit: number, tex: WebGLTexture): void {
		if (!gl) return;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, tex);
	}

	function draw(target: Tex | null, w: number, h: number): void {
		if (!gl || !quad) return;
		// Setting canvas width resets GL state, including this attrib.
		gl.bindBuffer(gl.ARRAY_BUFFER, quad);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
		gl.viewport(0, 0, w, h);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}

	function enqueue(x: number, y: number, vx: number, vy: number, color: InkColor, sigma: number, amount: number, wet = 0): void {
		if (queue.length > 64) queue.shift();
		queue.push({
			x,
			y,
			vx,
			vy,
			sigma,
			r: clamp01(color[0]) * amount,
			g: clamp01(color[1]) * amount,
			b: clamp01(color[2]) * amount,
			wet,
		});
	}

	/** Queue a scripted splat; over a painting it also lays coverage so the dye reads as opaque ink. */
	function enqueueCover(x: number, y: number, vx: number, vy: number, color: InkColor, sigma: number, amount: number): void {
		enqueue(x, y, vx, vy, color, sigma, amount, overPainting() ? 0.6 : 0);
		const s = queue[queue.length - 1];
		if (s && overPainting()) s.cover = clamp01(amount);
	}

	function paint(x: number, y: number, dx: number, dy: number, color: InkColor): void {
		const steps = Math.max(1, Math.min(12, Math.ceil(Math.hypot(dx, dy) / 0.01)));
		// Over a painting the pointer is a wet brush: it re-wets the paint and drags it, tinting only a little.
		const ink = overPainting() ? clamp01(getConfig().paintingInk) : 1;
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			enqueue(
				x - dx * (1 - t),
				y - dy * (1 - t),
				(dx * POINTER_FORCE) / steps,
				(dy * POINTER_FORCE) / steps,
				color,
				POINTER_SIGMA,
				overPainting() ? POINTER_AMOUNT * 0.12 * ink : POINTER_AMOUNT,
				overPainting() ? 0.9 * ink : 0,
			);
		}
	}

	/** A painting is on screen (drawing, holding or being cleaned), as opposed to plain Ink. */
	function overPainting(): boolean {
		return painting && !resting;
	}

	function burst(): void {
		const colors = getConfig().colors;
		const originX = 0.64;
		const originY = 0.42;
		for (let i = 0; i < 3; i++) {
			const color = colors[i % colors.length];
			if (color === undefined) return;
			const angle = (i / 3) * Math.PI * 2;
			const speed = 0.18;
			enqueue(
				originX + Math.cos(angle) * 0.05,
				originY + Math.sin(angle) * 0.06,
				Math.cos(angle + 1.6) * speed,
				Math.sin(angle + 1.6) * speed,
				color,
				0.18,
				overPainting() ? 0 : 0.85,
			);
		}
	}

	function ambientSplat(): void {
		const colors = getConfig().colors;
		const color = colors[ambientSlot % colors.length];
		ambientSlot += 1;
		if (color === undefined) return;
		const angle = Math.random() * Math.PI * 2;
		const speed = 0.16 + Math.random() * 0.12;
		// Over a painting, ambient currents only stir the water; dry paint just ripples on screen.
		enqueue(0.22 + Math.random() * 0.56, 0.2 + Math.random() * 0.6, Math.cos(angle) * speed, Math.sin(angle) * speed, color, 0.14, overPainting() ? 0 : 0.5);
	}

	function splatInto(pair: Pair, rgb: readonly [number, number, number], s: Splat, cover = 0): void {
		bindProgram(linked.splat);
		gl.uniform1i(splatLoc.u_target ?? null, 0);
		bind(0, pair.read.tex);
		gl.uniform2f(splatLoc.u_point ?? null, s.x, s.y);
		gl.uniform4f(splatLoc.u_color ?? null, rgb[0], rgb[1], rgb[2], cover);
		gl.uniform1f(splatLoc.u_sigma ?? null, s.sigma);
		gl.uniform1f(splatLoc.u_aspect ?? null, pair.w / Math.max(1, pair.h));
		draw(pair.write, pair.w, pair.h);
		pair.swap();
	}

	function advect(field: Pair, vel: Pair, dt: number, fade: number): void {
		bindProgram(linked.advect);
		gl.uniform1i(advectLoc.u_velocity ?? null, 0);
		gl.uniform1i(advectLoc.u_source ?? null, 1);
		bind(0, vel.read.tex);
		bind(1, field.read.tex);
		gl.uniform1f(advectLoc.u_dt ?? null, dt);
		gl.uniform1f(advectLoc.u_fade ?? null, fade);
		draw(field.write, field.w, field.h);
		field.swap();
	}

	/** Project the velocity so splats curl instead of pushing outward, then carry the dye. */
	function solve(dt: number): void {
		if (!velocity || !dye || !pressure || !curlTex || !divTex || !wetPair) return;
		const fadeVel = Math.exp(-VELOCITY_DECAY * dt);
		const fadeDye = Math.exp(-Math.max(0, getConfig().dissipation) * DYE_DECAY_SCALE * dt);
		if (painting) gallery(dt);
		// After a clean the gallery rests in plain Ink: normal pointer dye, ambient splats and fading.
		const plain = painting && resting;
		backdropIn = Math.min(1, backdropIn + dt / BACKDROP_IN);
		for (const s of queue) {
			splatInto(velocity, [s.vx, s.vy, 0], s);
			if (s.r + s.g + s.b > 0 || (s.cover ?? 0) > 0) splatInto(dye, [s.r, s.g, s.b], s, s.cover ?? 0);
			if (painting && s.wet > 0) splatInto(wetPair, [s.wet, 0, 0], s);
		}
		queue.length = 0;

		advect(velocity, velocity, dt, fadeVel);

		const texel: [number, number] = [1 / velocity.w, 1 / velocity.h];
		bindProgram(linked.curl);
		gl.uniform1i(curlLoc.u_velocity ?? null, 0);
		gl.uniform2f(curlLoc.u_texel ?? null, texel[0], texel[1]);
		bind(0, velocity.read.tex);
		draw(curlTex, velocity.w, velocity.h);

		bindProgram(linked.vort);
		gl.uniform1i(vortLoc.u_velocity ?? null, 0);
		gl.uniform1i(vortLoc.u_curl ?? null, 1);
		gl.uniform2f(vortLoc.u_texel ?? null, texel[0], texel[1]);
		gl.uniform1f(vortLoc.u_dt ?? null, dt);
		gl.uniform1f(vortLoc.u_scale ?? null, VORTICITY);
		bind(0, velocity.read.tex);
		bind(1, curlTex.tex);
		draw(velocity.write, velocity.w, velocity.h);
		velocity.swap();

		bindProgram(linked.div);
		gl.uniform1i(divLoc.u_velocity ?? null, 0);
		gl.uniform2f(divLoc.u_texel ?? null, texel[0], texel[1]);
		bind(0, velocity.read.tex);
		draw(divTex, velocity.w, velocity.h);

		bindProgram(linked.pressure);
		gl.uniform1i(pressureLoc.u_pressure ?? null, 0);
		gl.uniform1i(pressureLoc.u_divergence ?? null, 1);
		gl.uniform2f(pressureLoc.u_texel ?? null, texel[0], texel[1]);
		bind(1, divTex.tex);
		for (let i = 0; i < PRESSURE_ITERS; i++) {
			bind(0, pressure.read.tex);
			draw(pressure.write, pressure.w, pressure.h);
			pressure.swap();
		}

		bindProgram(linked.gradient);
		gl.uniform1i(gradientLoc.u_velocity ?? null, 0);
		gl.uniform1i(gradientLoc.u_pressure ?? null, 1);
		gl.uniform2f(gradientLoc.u_texel ?? null, texel[0], texel[1]);
		bind(0, velocity.read.tex);
		bind(1, pressure.read.tex);
		draw(velocity.write, velocity.w, velocity.h);
		velocity.swap();

		const aspect = canvas.width / Math.max(1, canvas.height);
		if (painting && !plain) {
			bindProgram(linked.wet);
			gl.uniform1i(wetLoc.u_velocity ?? null, 0);
			gl.uniform1i(wetLoc.u_wet ?? null, 1);
			gl.uniform1f(wetLoc.u_dt ?? null, dt);
			gl.uniform1f(wetLoc.u_decay ?? null, Math.exp(-dt / DRY_SECONDS));
			bind(0, velocity.read.tex);
			bind(1, wetPair.read.tex);
			draw(wetPair.write, wetPair.w, wetPair.h);
			wetPair.swap();

			bindProgram(linked.paintAdvect);
			gl.uniform1i(paintAdvectLoc.u_velocity ?? null, 0);
			gl.uniform1i(paintAdvectLoc.u_source ?? null, 1);
			gl.uniform1i(paintAdvectLoc.u_wet ?? null, 2);
			gl.uniform2f(paintAdvectLoc.u_texel ?? null, 1 / dye.w, 1 / dye.h);
			gl.uniform2f(paintAdvectLoc.u_aspect ?? null, aspect, 1);
			gl.uniform1f(paintAdvectLoc.u_dt ?? null, dt);
			gl.uniform1f(paintAdvectLoc.u_wash ?? null, erase > 0 ? Math.exp(-dt * ERASE_FADE) : 1);
			// Clean: paint fades faster toward the end, so it swirls first and is gone by the end.
			const ck = clean > 0 ? 1 - clean / CLEAN_SECONDS : 0;
			gl.uniform1f(paintAdvectLoc.u_fade ?? null, clean > 0 ? Math.exp(-dt * (0.25 + 3.0 * ck * ck)) : 1);
			bind(0, velocity.read.tex);
			bind(1, dye.read.tex);
			bind(2, wetPair.read.tex);
			draw(dye.write, dye.w, dye.h);
			dye.swap();
		} else {
			advect(dye, velocity, dt, fadeDye);
		}

		bindProgram(linked.display);
		gl.uniform1i(displayLoc.u_dye ?? null, 0);
		gl.uniform1i(displayLoc.u_velocity ?? null, 1);
		gl.uniform1i(displayLoc.u_wet ?? null, 2);
		gl.uniform2f(displayLoc.u_texel ?? null, 1 / dye.w, 1 / dye.h);
		gl.uniform2f(displayLoc.u_aspect ?? null, aspect, 1);
		gl.uniform1f(displayLoc.u_paint ?? null, painting && !plain ? 1 : 0);
		gl.uniform1f(displayLoc.u_show ?? null, painting && !plain ? paintMix : 1);
		gl.uniform1f(displayLoc.u_time ?? null, time);
		const backdrop = getConfig();
		gl.uniform1f(displayLoc.u_backdrop ?? null, Math.min(1, Math.max(0, backdrop.backdrop)) * smoothstep01(backdropIn) * (clean > 0 ? paintMix : 1));
		gl.uniform3f(displayLoc.u_backdropColor ?? null, backdrop.backdropColor[0], backdrop.backdropColor[1], backdrop.backdropColor[2]);
		bind(0, dye.read.tex);
		bind(1, velocity.read.tex);
		bind(2, wetPair.read.tex);
		draw(null, canvas.width, canvas.height);
	}

	function sample(clientX: number, clientY: number, time: number): void {
		const rect = canvas.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) return;
		const inside = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
		if (!inside) {
			prevX = Number.NaN;
			prevY = Number.NaN;
			return;
		}
		const x = (clientX - rect.left) / rect.width;
		const y = 1 - (clientY - rect.top) / rect.height;
		const colors = getConfig().colors;
		const entered = Number.isNaN(prevX) || time - lastMoveAt > STROKE_GAP_MS;
		if (entered) colorSlot = (colorSlot + 1) % Math.max(1, colors.length);
		const color = colors[colorSlot];
		if (color === undefined) return;
		if (!Number.isNaN(prevX) && Math.hypot(x - prevX, (y - prevY) * (rect.height / Math.max(1, rect.width))) > MOVE_JITTER) sinceMove = 0;
		if (Number.isNaN(prevX)) enqueue(x, y, 0, 0, color, POINTER_SIGMA, overPainting() ? 0 : POINTER_AMOUNT);
		else paint(x, y, x - prevX, y - prevY, color);
		prevX = x;
		prevY = y;
		lastMoveAt = time;
		idle = 0;
	}

	function onPointer(event: PointerEvent): void {
		if (!getConfig().interactive) return;
		const coalesced = event.getCoalescedEvents?.() ?? [];
		const events = coalesced.length > 0 ? coalesced : [event];
		for (const point of events) sample(point.clientX, point.clientY, point.timeStamp);
	}

	function frame(now: number): void {
		if (dead) return;
		raf = requestAnimationFrame(frame);
		if (!inView || document.hidden) {
			last = now;
			acc = 0;
			return;
		}
		const dt = Math.min(0.05, (now - last) / 1000);
		last = now;
		resize();
		acc += dt;
		let guard = 0;
		while (acc >= STEP && guard < 2) {
			const every = getConfig().ambientEvery;
			if (every > 0) {
				idle += STEP;
				if (idle >= every) {
					idle = 0;
					ambientSplat();
				}
			}
			solve(STEP);
			acc -= STEP;
			guard += 1;
		}
	}

	const onResize = (): void => resize();
	const observer = new IntersectionObserver((entries) => {
		inView = entries[entries.length - 1]?.isIntersecting ?? false;
	});
	observer.observe(canvas);
	window.addEventListener("pointermove", onPointer, { passive: true });
	window.addEventListener("pointerdown", onPointer, { passive: true });
	window.addEventListener("resize", onResize);

	resize();
	if (getConfig().burstOnMount) burst();
	solve(STEP);
	raf = requestAnimationFrame(frame);

	function clearField(t: Tex): void {
		gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	function clearPair(pair: Pair | null): void {
		if (!pair) return;
		clearField(pair.read);
		clearField(pair.write);
	}

	const dispose = (): void => {
		if (dead) return;
		dead = true;
		cancelAnimationFrame(raf);
		observer.disconnect();
		window.removeEventListener("pointermove", onPointer);
		window.removeEventListener("pointerdown", onPointer);
		window.removeEventListener("resize", onResize);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		dropOwned();
		current = null;
		job = null;
		ready = null;
		if (strokeBuf) gl.deleteBuffer(strokeBuf);
		if (brushVao) gl.deleteVertexArray(brushVao);
		if (quad) gl.deleteBuffer(quad);
		for (const prog of programs) if (prog) gl.deleteProgram(prog);
	};

	return {
		dispose,
		destroy: dispose,
		lift: (): void => {
			scriptX = Number.NaN;
			scriptY = Number.NaN;
		},
		clear: (): void => {
			if (dead) return;
			queue.length = 0;
			scriptX = Number.NaN;
			scriptY = Number.NaN;
			clearDye();
			clearPair(velocity);
			clearPair(pressure);
			clearPair(wetPair);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		},
		splat: (x, y, color, opts = {}): void => {
			if (dead) return;
			enqueueCover(x, y, opts.vx ?? 0, opts.vy ?? 0, color, opts.sigma ?? POINTER_SIGMA, opts.amount ?? POINTER_AMOUNT);
			idle = 0;
		},
		drawTo: (x, y, color): void => {
			if (dead) return;
			if (Number.isNaN(scriptX)) enqueueCover(x, y, 0, 0, color, POINTER_SIGMA, POINTER_AMOUNT);
			else {
				const dx = x - scriptX;
				const dy = y - scriptY;
				const steps = Math.max(1, Math.min(12, Math.ceil(Math.hypot(dx, dy) / 0.01)));
				for (let i = 1; i <= steps; i++) {
					const t = i / steps;
					enqueueCover(x - dx * (1 - t), y - dy * (1 - t), (dx * POINTER_FORCE) / steps, (dy * POINTER_FORCE) / steps, color, POINTER_SIGMA, POINTER_AMOUNT);
				}
			}
			scriptX = x;
			scriptY = y;
			idle = 0;
		},
	};
}
