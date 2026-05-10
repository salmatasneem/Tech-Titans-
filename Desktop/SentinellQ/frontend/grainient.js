/**
 * SentinelIQ — Grainient Animated Background
 * Pure WebGL2, zero external dependencies.
 * Ported from the React Bits Grainient component spec.
 */

const VERTEX_SRC = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAGMENT_SRC = `#version 300 es
precision highp float;
uniform vec2 iResolution;
uniform float iTime;
uniform float uTimeSpeed;
uniform float uColorBalance;
uniform float uWarpStrength;
uniform float uWarpFrequency;
uniform float uWarpSpeed;
uniform float uWarpAmplitude;
uniform float uBlendAngle;
uniform float uBlendSoftness;
uniform float uRotationAmount;
uniform float uNoiseScale;
uniform float uGrainAmount;
uniform float uGrainScale;
uniform float uGrainAnimated;
uniform float uContrast;
uniform float uGamma;
uniform float uSaturation;
uniform vec2 uCenterOffset;
uniform float uZoom;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;
out vec4 fragColor;

#define S(a,b,t) smoothstep(a,b,t)
mat2 Rot(float a){float s=sin(a),c=cos(a);return mat2(c,-s,s,c);}
vec2 hash(vec2 p){p=vec2(dot(p,vec2(2127.1,81.17)),dot(p,vec2(1269.5,283.37)));return fract(sin(p)*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);
  float n=mix(
    mix(dot(-1.0+2.0*hash(i+vec2(0,0)),f-vec2(0,0)),dot(-1.0+2.0*hash(i+vec2(1,0)),f-vec2(1,0)),u.x),
    mix(dot(-1.0+2.0*hash(i+vec2(0,1)),f-vec2(0,1)),dot(-1.0+2.0*hash(i+vec2(1,1)),f-vec2(1,1)),u.x),
    u.y);
  return 0.5+0.5*n;
}

void main(){
  float t = iTime * uTimeSpeed;
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  float ratio = iResolution.x / iResolution.y;
  vec2 tuv = uv - 0.5 + uCenterOffset;
  tuv /= max(uZoom, 0.001);

  float degree = noise(vec2(t*0.1, tuv.x*tuv.y) * uNoiseScale);
  tuv.y *= 1.0/ratio;
  tuv *= Rot(radians((degree-0.5)*uRotationAmount + 180.0));
  tuv.y *= ratio;

  float frequency = uWarpFrequency;
  float ws = max(uWarpStrength, 0.001);
  float amplitude = uWarpAmplitude / ws;
  float warpTime = t * uWarpSpeed;
  tuv.x += sin(tuv.y * frequency + warpTime) / amplitude;
  tuv.y += sin(tuv.x * (frequency*1.5) + warpTime) / (amplitude*0.5);

  vec3 col1  = uColor1;
  vec3 col2  = uColor2;
  vec3 col3  = uColor3;
  float b = uColorBalance;
  float soft = max(uBlendSoftness, 0.0);
  mat2 blendRot = Rot(radians(uBlendAngle));
  float blendX = (tuv * blendRot).x;
  vec3 layer1 = mix(col3, col2, S(-0.3-b-soft, 0.2-b+soft, blendX));
  vec3 layer2 = mix(col2, col1, S(-0.3-b-soft, 0.2-b+soft, blendX));
  vec3 col = mix(layer1, layer2, S(0.5-b+soft, -0.3-b-soft, tuv.y));

  vec2 grainUv = uv * max(uGrainScale, 0.001);
  if (uGrainAnimated > 0.5) grainUv += vec2(iTime*0.05);
  float grain = fract(sin(dot(grainUv, vec2(12.9898, 78.233))) * 43758.5453);
  col += (grain - 0.5) * uGrainAmount;

  col = (col - 0.5) * uContrast + 0.5;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, uSaturation);
  col = pow(max(col, 0.0), vec3(1.0/max(uGamma, 0.001)));
  col = clamp(col, 0.0, 1.0);

  fragColor = vec4(col, 1.0);
}`;

function hexToRgb(hex) {
  const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r ? [parseInt(r[1],16)/255, parseInt(r[2],16)/255, parseInt(r[3],16)/255] : [1,1,1];
}

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('[Grainient] Shader error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function buildProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('[Grainient] Link error:', gl.getProgramInfoLog(prog));
    return null;
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

/**
 * Mount the Grainient WebGL animation into a container element.
 * @param {string|HTMLElement} target  — container element or its ID
 * @param {Object} opts                — overrides for any Grainient prop
 * @returns {Function}                 — cleanup / stop function
 */
function initGrainient(target, opts = {}) {
  const container = typeof target === 'string' ? document.getElementById(target) : target;
  if (!container) { console.warn('[Grainient] Container not found:', target); return () => {}; }

  const o = {
    timeSpeed:      0.12,   // Slower — more subtle
    colorBalance:   0.1,
    warpStrength:   0.5,    // Reduced warp
    warpFrequency:  3.5,
    warpSpeed:      0.8,    // Slow and calm
    warpAmplitude:  80.0,   // Higher = gentler distortion
    blendAngle:     15.0,
    blendSoftness:  0.15,   // Softer edges
    rotationAmount: 250.0,  // Less rotation
    noiseScale:     1.5,
    grainAmount:    0.04,   // Very subtle grain
    grainScale:     2.5,
    grainAnimated:  false,
    contrast:       1.1,    // Low contrast = gentle
    gamma:          1.1,
    saturation:     0.85,   // Slightly desaturated for elegance
    centerX:        0.0,
    centerY:        0.0,
    zoom:           1.1,
    // Royal Blue + Gold palette
    color1: '#F5C542',   // Gold / Royal Yellow
    color2: '#1a3a8f',   // Deep Royal Blue
    color3: '#0a1628',   // Very dark navy (base)
    ...opts
  };

  // Create canvas
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;display:block;opacity:0.6;';
  container.style.position = container.style.position || 'relative';
  container.insertBefore(canvas, container.firstChild);

  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) { console.warn('[Grainient] WebGL2 not supported'); return () => {}; }

  const program = buildProgram(gl);
  if (!program) return () => {};

  gl.useProgram(program);

  // Full-screen triangle (avoids diagonal seam of two triangles)
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  // Cache uniform locations
  const U = {};
  const uniformNames = [
    'iResolution','iTime','uTimeSpeed','uColorBalance','uWarpStrength',
    'uWarpFrequency','uWarpSpeed','uWarpAmplitude','uBlendAngle','uBlendSoftness',
    'uRotationAmount','uNoiseScale','uGrainAmount','uGrainScale','uGrainAnimated',
    'uContrast','uGamma','uSaturation','uCenterOffset','uZoom',
    'uColor1','uColor2','uColor3'
  ];
  uniformNames.forEach(n => { U[n] = gl.getUniformLocation(program, n); });

  // Set static uniforms once
  gl.uniform1f(U.uTimeSpeed,      o.timeSpeed);
  gl.uniform1f(U.uColorBalance,   o.colorBalance);
  gl.uniform1f(U.uWarpStrength,   o.warpStrength);
  gl.uniform1f(U.uWarpFrequency,  o.warpFrequency);
  gl.uniform1f(U.uWarpSpeed,      o.warpSpeed);
  gl.uniform1f(U.uWarpAmplitude,  o.warpAmplitude);
  gl.uniform1f(U.uBlendAngle,     o.blendAngle);
  gl.uniform1f(U.uBlendSoftness,  o.blendSoftness);
  gl.uniform1f(U.uRotationAmount, o.rotationAmount);
  gl.uniform1f(U.uNoiseScale,     o.noiseScale);
  gl.uniform1f(U.uGrainAmount,    o.grainAmount);
  gl.uniform1f(U.uGrainScale,     o.grainScale);
  gl.uniform1f(U.uGrainAnimated,  o.grainAnimated ? 1.0 : 0.0);
  gl.uniform1f(U.uContrast,       o.contrast);
  gl.uniform1f(U.uGamma,          o.gamma);
  gl.uniform1f(U.uSaturation,     o.saturation);
  gl.uniform2f(U.uCenterOffset,   o.centerX, o.centerY);
  gl.uniform1f(U.uZoom,           o.zoom);
  gl.uniform3fv(U.uColor1,        hexToRgb(o.color1));
  gl.uniform3fv(U.uColor2,        hexToRgb(o.color2));
  gl.uniform3fv(U.uColor3,        hexToRgb(o.color3));

  // Resize helper
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(container.clientWidth  * dpr);
    const h = Math.floor(container.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width  = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U.iResolution, w, h);
    }
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // Render loop
  let raf = null;
  const t0 = performance.now();
  function loop(now) {
    gl.uniform1f(U.iTime, (now - t0) * 0.001);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  // Return cleanup
  return function destroy() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    gl.deleteProgram(program);
    gl.deleteBuffer(buf);
    gl.deleteVertexArray(vao);
    try { container.removeChild(canvas); } catch {}
  };
}

window.initGrainient = initGrainient;
