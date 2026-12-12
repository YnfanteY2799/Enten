export type InkColor = readonly [number, number, number];

export type InkRuntimeConfig = {
	colors: ReadonlyArray<InkColor>;
	burstOnMount: boolean;
	ambientEvery: number;
	interactive: boolean;
	dissipation: number;
};

const STEP = 1 / 60;
const VORTICITY = 8;
const POINTER_FORCE = 14;
const DYE_LONG_EDGE = 300;
const PRESSURE_ITERS = 10;
const STROKE_GAP_MS = 160;
const POINTER_SIGMA = 0.055;
const POINTER_AMOUNT = 0.55;
const VELOCITY_DECAY = 0.85;
const DYE_DECAY_SCALE = 0.32;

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
uniform vec3 u_color;
uniform float u_sigma;
uniform float u_aspect;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 p = v_uv - u_point;
	p.x *= u_aspect;
	float g = exp(-dot(p, p) / max(u_sigma * u_sigma, 1e-6));
	fragColor = texture(u_target, v_uv) + vec4(u_color * g, 0.0);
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

const DISPLAY = `#version 300 es
precision highp float;
uniform sampler2D u_dye;
uniform vec2 u_texel;
in vec2 v_uv;
out vec4 fragColor;
void main() {
	vec2 px = u_texel * 1.6;
	vec3 c = texture(u_dye, v_uv).rgb * 0.36;
	c += texture(u_dye, v_uv + vec2(px.x, 0.0)).rgb * 0.16;
	c += texture(u_dye, v_uv - vec2(px.x, 0.0)).rgb * 0.16;
	c += texture(u_dye, v_uv + vec2(0.0, px.y)).rgb * 0.16;
	c += texture(u_dye, v_uv - vec2(0.0, px.y)).rgb * 0.16;
	c = max(c, vec3(0.0));
	vec3 tone = c / (vec3(1.0) + c * 0.45);
	float luma = max(tone.r, max(tone.g, tone.b));
	float a = clamp(luma * 1.2, 0.0, 0.92);
	fragColor = vec4(tone, a);
}`;

type Splat = {
	x: number;
	y: number;
	r: number;
	g: number;
	b: number;
	vx: number;
	vy: number;
	sigma: number;
};

type Tex = { tex: WebGLTexture; fbo: WebGLFramebuffer };

type Pair = {
	read: Tex;
	w: number;
	h: number;
	write: Tex;
	swap: () => void;
};

type Locs = Record<string, WebGLUniformLocation | null>;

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

function makeProgram(gl: WebGL2RenderingContext, frag: string): WebGLProgram | null {
	const vs = shader(gl, gl.VERTEX_SHADER, VERT);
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

/**
 * Stable-fluids dye on the canvas. Pointer splats and the fade rate come from `getConfig` each step.
 * Returns a handle (or `null` when float render targets are missing).
 */
export function mountInk(canvas: HTMLCanvasElement, getConfig: () => InkRuntimeConfig): InkHandle | null {
	const context = canvas.getContext("webgl2", {
		alpha: true,
		depth: false,
		stencil: false,
		antialias: false,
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
	const programs = [splatProg, advectProg, curlProg, vortProg, divProg, pressureProg, gradientProg, displayProg];
	if (!splatProg || !advectProg || !curlProg || !vortProg || !divProg || !pressureProg || !gradientProg || !displayProg) {
		for (const prog of programs) if (prog) gl.deleteProgram(prog);
		return null;
	}
	// Same as `gl` above: closures do not keep the narrowed program types.
	const linked = {
		div: divProg,
		curl: curlProg,
		vort: vortProg,
		splat: splatProg,
		advect: advectProg,
		display: displayProg,
		pressure: pressureProg,
		gradient: gradientProg,
	};

	const splatLoc = locs(gl, splatProg, ["u_target", "u_point", "u_color", "u_sigma", "u_aspect"]);
	const vortLoc = locs(gl, vortProg, ["u_velocity", "u_curl", "u_texel", "u_dt", "u_scale"]);
	const pressureLoc = locs(gl, pressureProg, ["u_pressure", "u_divergence", "u_texel"]);
	const advectLoc = locs(gl, advectProg, ["u_velocity", "u_source", "u_dt", "u_fade"]);
	const gradientLoc = locs(gl, gradientProg, ["u_velocity", "u_pressure", "u_texel"]);
	const displayLoc = locs(gl, displayProg, ["u_dye", "u_texel"]);
	const curlLoc = locs(gl, curlProg, ["u_velocity", "u_texel"]);
	const divLoc = locs(gl, divProg, ["u_velocity", "u_texel"]);

	const quad = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, quad);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	gl.disable(gl.BLEND);

	let pressure: Pair | null = null;
	let velocity: Pair | null = null;
	let curlTex: Tex | null = null;
	let divTex: Tex | null = null;
	let dye: Pair | null = null;
	const queue: Array<Splat> = [];
	const owned: Array<Tex> = [];
	let last = performance.now();
	let prevX = Number.NaN;
	let prevY = Number.NaN;
	let ambientSlot = 0;
	let lastMoveAt = 0;
	let colorSlot = -1;
	let inView = true;
	let dead = false;
	let idle = 0;
	let raf = 0;
	let acc = 0;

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
		pressure = null;
		curlTex = null;
		divTex = null;
		dye = null;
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
		const scale = Math.min(1, DYE_LONG_EDGE / Math.max(cw, ch));
		const dw = Math.max(32, Math.round(cw * scale));
		const dh = Math.max(32, Math.round(ch * scale));
		if (dye && dye.w === dw && dye.h === dh) return;
		dropOwned();
		const vw = Math.max(16, dw >> 1);
		const vh = Math.max(16, dh >> 1);
		velocity = makePair(vw, vh);
		dye = makePair(dw, dh);
		pressure = makePair(vw, vh);
		curlTex = makeTex(vw, vh);
		divTex = makeTex(vw, vh);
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

	function enqueue(x: number, y: number, vx: number, vy: number, color: InkColor, sigma: number, amount: number): void {
		if (queue.length > 48) queue.shift();
		queue.push({
			x,
			y,
			vx,
			vy,
			sigma,
			r: clamp01(color[0]) * amount,
			g: clamp01(color[1]) * amount,
			b: clamp01(color[2]) * amount,
		});
	}

	function paint(x: number, y: number, dx: number, dy: number, color: InkColor): void {
		const steps = Math.max(1, Math.min(12, Math.ceil(Math.hypot(dx, dy) / 0.01)));
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			enqueue(x - dx * (1 - t), y - dy * (1 - t), (dx * POINTER_FORCE) / steps, (dy * POINTER_FORCE) / steps, color, POINTER_SIGMA, POINTER_AMOUNT);
		}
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
				0.85,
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
		enqueue(0.22 + Math.random() * 0.56, 0.2 + Math.random() * 0.6, Math.cos(angle) * speed, Math.sin(angle) * speed, color, 0.14, 0.5);
	}

	function splatInto(pair: Pair, rgb: readonly [number, number, number], s: Splat): void {
		bindProgram(linked.splat);
		gl.uniform1i(splatLoc.u_target ?? null, 0);
		bind(0, pair.read.tex);
		gl.uniform2f(splatLoc.u_point ?? null, s.x, s.y);
		gl.uniform3f(splatLoc.u_color ?? null, rgb[0], rgb[1], rgb[2]);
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
		if (!velocity || !dye || !pressure || !curlTex || !divTex) return;
		const fadeVel = Math.exp(-VELOCITY_DECAY * dt);
		const fadeDye = Math.exp(-Math.max(0, getConfig().dissipation) * DYE_DECAY_SCALE * dt);
		for (const s of queue) {
			splatInto(velocity, [s.vx, s.vy, 0], s);
			splatInto(dye, [s.r, s.g, s.b], s);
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

		advect(dye, velocity, dt, fadeDye);

		bindProgram(linked.display);
		gl.uniform1i(displayLoc.u_dye ?? null, 0);
		gl.uniform2f(displayLoc.u_texel ?? null, 1 / dye.w, 1 / dye.h);
		bind(0, dye.read.tex);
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
		if (Number.isNaN(prevX)) enqueue(x, y, 0, 0, color, POINTER_SIGMA, POINTER_AMOUNT);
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

	function clearField(slot: Tex | null, w: number, h: number): void {
		if (!gl || !slot) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
		gl.viewport(0, 0, w, h);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	function clearPair(pair: Pair | null): void {
		if (!pair) return;
		clearField(pair.read, pair.w, pair.h);
		clearField(pair.write, pair.w, pair.h);
	}

	const handle: InkHandle = {
		lift: (): void => {
			prevX = Number.NaN;
			prevY = Number.NaN;
		},
		clear: (): void => {
			if (dead || !gl) return;
			queue.length = 0;
			prevX = Number.NaN;
			prevY = Number.NaN;
			clearPair(dye);
			clearPair(velocity);
			clearPair(pressure);
			if (curlTex && velocity) clearField(curlTex, velocity.w, velocity.h);
			if (divTex && velocity) clearField(divTex, velocity.w, velocity.h);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		},
		splat: (x, y, color, opts = {}): void => {
			if (dead) return;
			enqueue(x, y, opts.vx ?? 0, opts.vy ?? 0, color, opts.sigma ?? POINTER_SIGMA, opts.amount ?? POINTER_AMOUNT);
			idle = 0;
		},
		drawTo: (x, y, color): void => {
			if (dead) return;
			if (Number.isNaN(prevX)) enqueue(x, y, 0, 0, color, POINTER_SIGMA, POINTER_AMOUNT);
			else paint(x, y, x - prevX, y - prevY, color);
			prevX = x;
			prevY = y;
			idle = 0;
		},
		destroy: (): void => {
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
			if (quad) gl.deleteBuffer(quad);
			for (const prog of programs) if (prog) gl.deleteProgram(prog);
		},
	};

	return handle;
}
