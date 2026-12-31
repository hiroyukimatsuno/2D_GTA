// Hardware-Accelerated WebGL 2D Dynamic Lighting, Neon Bloom & Wet-Asphalt Specular Shimmer Compositor
// Runs as a transparent GPU overlay on top of #game-canvas; falls back cleanly if WebGL is unavailable.

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;

uniform vec2 uRes;
uniform float uTime;
uniform float uNight;
uniform float uRain;
uniform float uNitro;
uniform int uLightCount;
uniform vec4 uLightPosRad[24]; // xy = screen UV (0..1), z = radius (in UV height units), w = intensity
uniform vec4 uLightColor[24];  // rgb = color, a = flicker/type

void main() {
  vec2 aspect = vec2(uRes.x / max(1.0, uRes.y), 1.0);
  vec2 p = vUv * aspect;

  vec3 accum = vec3(0.0);
  float alphaSum = 0.0;

  // Dynamic inverse-square GPU point/neon lights + wet-asphalt vertical specular shimmer when raining!
  for (int i = 0; i < 24; i++) {
    if (i >= uLightCount) break;
    vec4 lr = uLightPosRad[i];
    vec4 lc = uLightColor[i];
    vec2 lp = lr.xy * aspect;
    vec2 d = p - lp;
    float distSq = dot(d, d);
    float rad = max(0.02, lr.z);
    float atten = 1.0 / (1.0 + distSq / (rad * rad) * 4.5);
    float falloff = smoothstep(rad * 1.45, 0.0, sqrt(distSq));
    float strength = atten * falloff * lr.w;

    accum += lc.rgb * strength;
    alphaSum += strength;

    // Rainy wet-street downward shimmering specular streak below each light source!
    if (uRain > 0.05 && d.y < 0.0 && d.y > -rad * 1.35) {
      float wave = sin(vUv.y * 95.0 - uTime * 6.5 + float(i) * 2.1) * 0.008;
      float horiz = abs(d.x + wave);
      float streak = exp(-horiz * 28.0) * smoothstep(-rad * 1.35, 0.0, d.y) * uRain * lr.w * 0.52;
      accum += lc.rgb * streak;
      alphaSum += streak;
    }
  }

  // Subtle cyan-gold radial speed bloom during Nitro Boost
  if (uNitro > 0.01) {
    vec2 c = vUv - 0.5;
    float edge = smoothstep(0.28, 0.72, length(c));
    accum += vec3(0.28, 0.85, 1.0) * edge * uNitro * 0.24;
    alphaSum += edge * uNitro * 0.2;
  }

  // Clamp softly so gentle BOTW colors stay luminous without harsh clipping
  vec3 col = 1.0 - exp(-accum * (0.65 + uNight * 0.55));
  float a = clamp(alphaSum * (0.34 + uNight * 0.28), 0.0, 0.58);
  gl_FragColor = vec4(col, a);
}
`;

export class WebGLFXOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.program = null;
    this.enabled = false;
    this.lightsPosRad = new Float32Array(24 * 4);
    this.lightsColor = new Float32Array(24 * 4);

    if (!canvas) return;
    try {
      const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false });
      if (!gl) return;
      this.gl = gl;
      this.initProgram(gl);
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.enabled = true;
    } catch (_) {
      this.enabled = false;
    }
  }

  initProgram(gl) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh) || 'shader compile failed');
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'program link failed');
    }
    gl.useProgram(prog);
    this.program = prog;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.uRes = gl.getUniformLocation(prog, 'uRes');
    this.uTime = gl.getUniformLocation(prog, 'uTime');
    this.uNight = gl.getUniformLocation(prog, 'uNight');
    this.uRain = gl.getUniformLocation(prog, 'uRain');
    this.uNitro = gl.getUniformLocation(prog, 'uNitro');
    this.uLightCount = gl.getUniformLocation(prog, 'uLightCount');
    this.uLightPosRad = gl.getUniformLocation(prog, 'uLightPosRad');
    this.uLightColor = gl.getUniformLocation(prog, 'uLightColor');

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); // Additive hardware bloom!
  }

  resize() {
    if (!this.canvas || !this.gl) return;
    // Render lighting at 0.5x DPR for silky 60FPS and naturally soft bloom!
    const w = Math.max(2, Math.floor(window.innerWidth * 0.5));
    const h = Math.max(2, Math.floor(window.innerHeight * 0.5));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  render(world, renderer) {
    if (!this.enabled || !this.gl) return;
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (world.interiors && world.interiors.isInside) return;

    const hr = world.timeOfDay;
    let night = 0;
    if (hr >= 18.0 || hr < 6.0) {
      if (hr >= 18.0 && hr < 20.0) night = (hr - 18.0) / 2.0;
      else if (hr >= 4.5 && hr < 6.0) night = 1.0 - (hr - 4.5) / 1.5;
      else night = 1.0;
    } else if (hr >= 16.0 && hr < 18.0) {
      night = ((hr - 16.0) / 2.0) * 0.35;
    }
    const rain = world.weather === 'rain' ? 1.0 : 0.0;
    const nitro = world.player.vehicle && world.player.vehicle.nitroActive ? 1.0 : 0.0;

    // Collect up to 24 nearest glowing light sources in screen UV space!
    const cw = renderer.canvas.width;
    const ch = renderer.canvas.height;
    let count = 0;
    const pushLight = (wx, wy, wz, radPx, r, g, b, intensity) => {
      if (count >= 24) return;
      const pt = renderer.project3D(wx, wy, wz);
      const sx = cw / 2 + pt.x * renderer.zoom;
      const sy = ch / 2 + pt.y * renderer.zoom;
      if (sx < -140 || sx > cw + 140 || sy < -140 || sy > ch + 140) return;
      const u = sx / cw;
      const v = 1.0 - sy / ch; // WebGL Y is bottom-up
      const radUv = (radPx * renderer.zoom) / ch;
      const o = count * 4;
      this.lightsPosRad[o] = u;
      this.lightsPosRad[o + 1] = v;
      this.lightsPosRad[o + 2] = radUv;
      this.lightsPosRad[o + 3] = intensity;
      this.lightsColor[o] = r;
      this.lightsColor[o + 1] = g;
      this.lightsColor[o + 2] = b;
      this.lightsColor[o + 3] = 1.0;
      count++;
    };

    const hexToF = (hex) => {
      const n = parseInt((hex || '#ffd066').replace('#', ''), 16);
      return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    };

    // 1. Player vehicle headlights / nitro glow / muzzle flash
    if (world.player.vehicle && !world.player.vehicle.destroyed) {
      const v = world.player.vehicle;
      const hx = v.x + Math.cos(v.angle) * (v.length * 0.7);
      const hy = v.y + Math.sin(v.angle) * (v.length * 0.7);
      pushLight(hx, hy, 8, 120, 1.0, 0.96, 0.78, 0.45 + night * 0.45);
      if (v.nitroActive) {
        const rx = v.x - Math.cos(v.angle) * (v.length * 0.55);
        const ry = v.y - Math.sin(v.angle) * (v.length * 0.55);
        pushLight(rx, ry, 6, 95, 0.35, 0.88, 1.0, 0.85);
      }
    } else if (world.player.muzzleFlash > 0) {
      pushLight(world.player.x, world.player.y, 14, 110, 1.0, 0.86, 0.45, 0.95);
    }

    // 2. Siren lights on Police, SWAT, Ambulance, Firetruck
    for (const v of world.vehicles) {
      if (!v.sirenOn || v.destroyed || count >= 24) continue;
      const flash = Math.sin(v.sirenPhase) > 0;
      if (v.isPolice) {
        pushLight(v.x, v.y, 18, 95, flash ? 1.0 : 0.25, flash ? 0.28 : 0.78, flash ? 0.35 : 1.0, 0.72);
      } else {
        pushLight(v.x, v.y, 18, 95, 1.0, 0.28, 0.28, flash ? 0.72 : 0.3);
      }
    }

    // 3. Glowing Traffic Signals
    for (const tl of world.city.trafficLights) {
      if (count >= 24) break;
      const isG = tl.nsState === 'green';
      const isY = tl.nsState === 'yellow';
      pushLight(tl.x - 24, tl.y - 24, 34, 78, isG ? 0.3 : 1.0, isG ? 0.95 : isY ? 0.82 : 0.32, isG ? 0.5 : 0.3, 0.38 + night * 0.42);
    }

    // 4. Kabukicho & Shin-Okubo Street Arches + Commercial Neon Signboards (at dusk/night/rain!)
    if (night > 0.08 || rain > 0.5) {
      for (const lm of world.city.landmarks) {
        if (lm.type !== 'arch' || count >= 24) continue;
        pushLight(lm.x, lm.y, 62, 130, 1.0, 0.34, 0.3, 0.45 + night * 0.5);
      }
      for (const b of world.city.buildings) {
        if (!b.sign || !b.accentColor || count >= 24) continue;
        const [r, g, bl] = hexToF(b.accentColor);
        pushLight(b.x + b.w * 0.5, b.y + b.h, 36, 105, r, g, bl, 0.3 + night * 0.42);
      }
    }

    if (count === 0 && nitro <= 0.01) return;

    gl.useProgram(this.program);
    gl.uniform2f(this.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uTime, renderer.time);
    gl.uniform1f(this.uNight, night);
    gl.uniform1f(this.uRain, rain);
    gl.uniform1f(this.uNitro, nitro);
    gl.uniform1i(this.uLightCount, count);
    gl.uniform4fv(this.uLightPosRad, this.lightsPosRad);
    gl.uniform4fv(this.uLightColor, this.lightsColor);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
