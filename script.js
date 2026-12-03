// L-system fractal presets
const presets = {
  1: { name: "Koch snowflake",
       axiom: "F--F--F", rules: { F: "F+F--F+F" },
       angle: 60, draws: "F", iterations: 7 },
  2: { name: "Another fractal",
       axiom: "f-f-f-f", rules: { f: "ff-f-f-f-f-f+f" },
       angle: 85, draws: "f", iterations: 4 },
  3: { name: "Dragon curve",
       axiom: "FX", rules: { X: "X+YF+", Y: "-FX-Y" },
       angle: 90, draws: "F", iterations: 9 },
  4: { name: "Gosper curve",
       axiom: "A", rules: { A: "A-B--B+A++AA+B-", B: "+A-BB--B-A++A+B" },
       angle: 60, draws: "AB", iterations: 3 },
  5: { name: "Hilbert curve",
       axiom: "A", rules: { A: "+BF-AFA-FB+", B: "-AF+BFB+FA-" },
       angle: 90, draws: "F", iterations: 5 },
  6: { name: "Three-Sided Koch Curve Island",
       axiom: "F++F++F", rules: { F: "F-F++F-F" },
       angle: 60, draws: "F", iterations: 3 },
  7: { name: "Levy C curve",
        axiom: "F", rules: { F: "+F--F+" },
        angle: 45, draws: "F", iterations: 3 },
  8: { name: "Peano curve",
       axiom: "L", rules: { L: "+RF-LFL-FR+", R: "-LF+RFR+FL-" },
       angle: 80, draws: "LR", iterations: 4 },
  9: { name: "Quadratic Koch island",
        axiom: "F+F+F+F", rules: { F: "F+F-F-FF+F+F-F" },
        angle: 90, draws: "F", iterations: 1 },
};

let currentKey = 1; // The currently selected preset key
const maxSymbols = 200000; // Limit to avoid freezing the browser
let currentSentence = ""; // The current expanded L-system string
let statusMessage = ""; // Message to display if the drawing limit is exceeded

let segs = [];          // flat array: x1, y1, x2, y2, ... in unit coordinates
let segCount = 0;
let failed = false;     // true if the preset exceeds the drawing limit
let scl = 1, offX = 0, offY = 0;
 
// Animation state
let startMs = 0;        // when the current growth animation began
let growSeconds = 3;    // how long the growth phase lasts

//animation tweaks
const rippleAmp = 10; // amplitude of the ripple effect
const rippleFreq = 3; // frequency of the ripple effect
const rippleScale = 1.5; // scale of the ripple effect
const hueSpeed = 0.2; // speed of hue change in degrees per second

// mouse interaction
const mouseRadius = 120; // how far the cursor's influence reaches (px)
const mouseStrength = 40; // strength of mouse interaction for ripple effect
let rx, ry; // output of mouse interaction for warp effect

// shader setup
const FLIP_Y = true; // flip the y-axis for shader coordinates
let sh; // shader object
let pg; // p5.Graphics object for offscreen rendering
let ui; // p5.Graphics object for UI overlay

// audio interaction tweaks
const bassRipple = 12;      // extra ripple at full bass
const beatPulse = 0.09;     // scale kick on each beat (0.04 = 4%)
const midHue = 0.15;        // palette shift at full mids
const trebleGlow = 1.2;     // extra glow at full treble

// Audio State
let audioCtx, analyser, freqData; // Web Audio API objects
let audioSrc = null; // Audio source node (mic or file)
let micStream = null; // MediaStream from getUserMedia
let audioEl = null; // HTMLAudioElement for file playback
let audioFileUrl = null; // URL for the uploaded audio file
let audioOn = false; // true if audio is currently playing
let audioLabel = "no audio: press M for mic, or choose a file below"; // status message for audio state
const A = { bass: 0, mid: 0, treble: 0, level: 0, beat: 0 };   // smoothed features, ~0..1
const peak = { bass: 0.15, mid: 0.15, treble: 0.15 };          // running max for auto-gain
let bassAvg = 0, lastBeat = 0;

// Pause state and animation clock (advances only while not paused)
let paused = false;
let animMs = 0;
let lastMs = 0;

// Vertex and fragment shaders for post-processing
const shaderVert = `
precision highp float;
attribute vec3 aPosition;
attribute vec2 aTexCoord;
varying vec2 vUV;
void main() {
  vUV = aTexCoord;
  ${FLIP_Y ? "vUV.y = 1.0 - vUV.y;" : ""}
  vec4 p = vec4(aPosition, 1.0);
  p.xy = p.xy * 2.0 - 1.0;
  gl_Position = p;
}`;

// Fragment shader for color palette and glow effect
const shaderFrag = `
precision highp float; // precision qualifier for fragment shader
varying vec2 vUV; // varying variable to receive texture coordinates from vertex shader
uniform sampler2D uTex; // uniform variable for the input texture
uniform float uTime; // uniform variable for the elapsed time
uniform vec2 uRes; // uniform variable for the resolution of the output
uniform float uBass; // uniform variable for the bass level
uniform float uMid; // uniform variable for the mid level
uniform float uTreble; // uniform variable for the treble level
uniform float uBeat; // uniform variable for the beat level

//simple color palette
vec3 palette(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.5, 0.37, 0.67))); 
}
// Main fragment shader function
void main() {
  float shift = uTime * ${hueSpeed.toFixed(3)} + uMid * ${midHue.toFixed(3)};
  float spread = 2.0 + uBass * 2.0;

  vec4 s = texture2D(uTex, vUV);
  float cover = s.g;
  float pos = cover > 0.001 ? s.r / cover : 0.0;
  vec3 col = palette(pos * 0.8 + shift) * (1.0 + uBeat * 0.5);

  float sumR = 0.0, sumG = 0.0;
  for (int i = -3; i <= 3; i++) {
    for (int j = -3; j <= 3; j++) {
      vec4 n = texture2D(uTex, vUV + vec2(float(i), float(j)) * spread / uRes);
      sumR += n.r;
      sumG += n.g;
    }
  }
  float glow = sumG / 49.0;
  float glowPos = sumG > 0.001 ? sumR / sumG : 0.0;
  vec3 glowCol = palette(glowPos * 0.8 + shift);
  float glowAmt = 0.8 + uTreble * ${trebleGlow.toFixed(3)} + uBeat * 0.8;

  vec3 bg = vec3(0.04);
  vec3 outc = mix(bg, col, cover) + glowCol * glow * glowAmt;
  gl_FragColor = vec4(outc, 1.0);
}`;

// Setup the canvas, graphics buffers, and shader
function setup() {
  createCanvas(700, 700, WEBGL); // create a 700x700 canvas with WEBGL renderer
  pg = createGraphics(700, 700);   // 2D buffer the fractal is drawn into
  pg.pixelDensity(1); // avoid high-DPI scaling for consistent pixel coordinates
  pixelDensity(1); // avoid high-DPI scaling for consistent pixel coordinates
  ui = createGraphics(700, 700);   // 2D buffer for the UI overlay
  ui.pixelDensity(1); // avoid high-DPI scaling for consistent pixel coordinates
  sh = createShader(shaderVert, shaderFrag); // shader for post-processing
  rebuild(); // build the initial preset
  drawingContext.disable(drawingContext.DEPTH_TEST); // disable depth testing for 2D rendering  
  createFileInput(onAudioFile).class("file-input"); // file input for audio files
}
// Rebuild the current preset and compute the segments
function rebuild() {
  const p = presets[currentKey];
  const sentence = build(p);
  segs = [];
  segCount = 0;
  startMs = animMs;

  if (sentence === null) {
    failed = true;
    return;
  }
  failed = false;
  currentSentence = sentence;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  walk(sentence, p, (x1, y1, x2, y2) => {
    segs.push(x1, y1, x2, y2);
    minX = min(minX, x1, x2); maxX = max(maxX, x1, x2);
    minY = min(minY, y1, y2); maxY = max(maxY, y1, y2);
  });
  segCount = segs.length / 4;

  const margin = 30;
  scl = min((width - 2 * margin) / (maxX - minX),
            (height - 2 * margin) / (maxY - minY));
  offX = (width - (maxX - minX) * scl) / 2 - minX * scl;
  offY = (height - (maxY - minY) * scl) / 2 - minY * scl;

  // Bigger fractals take a little longer to draw
  growSeconds = constrain(segCount / 1500, 1.5, 6);
}

// Main draw loop: update animation clock, analyze audio, draw fractal, render shader, draw UI
function draw() {
   const now = millis();
  if (!paused) {
    animMs += now - lastMs;   // advance the animation clock
    analyzeAudio();           // hold audio values while paused
  }
  lastMs = now;
   drawFractal(); // draw the fractal into the offscreen buffer
   renderShader(sh); // render the shader with the fractal texture and audio parameters
   drawUI(); // draw the UI overlay
  }

  // Ensure the audio context is created and resumed
function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.3;
    freqData = new Uint8Array(analyser.frequencyBinCount);
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

// Stop and clean up any existing audio source
function stopAudio() {
  if (audioSrc) { try { audioSrc.disconnect(); } catch (e) {} audioSrc = null; }
  if (analyser) { try { analyser.disconnect(); } catch (e) {} }
  if (micStream) { micStream.getTracks().forEach(t => t.stop()); micStream = null; }
  if (audioEl) { audioEl.pause(); audioEl = null; }
  if (audioFileUrl) { URL.revokeObjectURL(audioFileUrl); audioFileUrl = null; }
  audioOn = false;
  audioLabel = "no audio: press M for mic, or choose a file below";
}
async function startMic() {
  ensureAudio();
  stopAudio();
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioSrc = audioCtx.createMediaStreamSource(micStream);
    audioSrc.connect(analyser);
    audioOn = true;
    audioLabel = "microphone";
  } catch (e) {
    audioLabel = "mic unavailable (" + e.name + ")";
  }
}

// Handle an uploaded audio file
function onAudioFile(f) {
  const file = f.file;
  if (!file || !file.type.startsWith("audio")) {
    audioLabel = "that doesn't look like an audio file";
    return;
  }
  ensureAudio(); // create the audio context if it doesn't exist
  stopAudio(); // stop any existing audio source
  audioFileUrl = URL.createObjectURL(file); // create a URL for the uploaded file
  audioEl = new Audio(audioFileUrl); // create an HTMLAudioElement for playback
  audioEl.loop = true; // loop the audio
  audioSrc = audioCtx.createMediaElementSource(audioEl); // create a MediaElementSourceNode from the audio element
  audioSrc.connect(analyser); // connect the source to the analyser
  analyser.connect(audioCtx.destination); // connect the analyser to the audio context destination (speakers)
  audioEl.play(); // start playback
  audioOn = true; // set the audioOn flag to true
  audioLabel = file.name; // update the audio label to show the file name
}

// Compute the average amplitude in a frequency band (low..high Hz)
function band(low, high) {
  const nyquist = audioCtx.sampleRate / 2;
  const lowIndex = floor(low / nyquist * freqData.length);
  const highIndex = ceil(high / nyquist * freqData.length);
  let sum = 0;
  for (let i = lowIndex; i <= highIndex; i++) sum += freqData[i];
  return sum / (highIndex - lowIndex + 1) / 255;
}

// Analyze the audio input and update the smoothed features in A
function analyzeAudio() {
  if (!audioOn) {
    for (const k in A) A[k] *= 0.9;   // fade out instead of freezing
    return;
  }
  analyser.getByteFrequencyData(freqData);
  const raw = { bass: band(20, 150), mid: band(150, 2000), treble: band(2000, 12000) };

  // Update the smoothed features A using a running max for auto-gain 
  // and fast attack/slow release smoothing
  for (const k of ["bass", "mid", "treble"]) {
    peak[k] = max(peak[k] * 0.998, raw[k], 0.15);   // running max for auto-gain
    const v = raw[k] / peak[k];
    A[k] += (v - A[k]) * (v > A[k] ? 0.85 : 0.08);  // fast attack, slow release
  }
  A.level = (A.bass + A.mid + A.treble) / 3;

  A.beat *= 0.9;
  bassAvg += (A.bass - bassAvg) * 0.05;
  if (A.bass > bassAvg * 1.25 + 0.08 && animMs - lastBeat > 150) {
    A.beat = 1;
    lastBeat = animMs;
  }
}

// Draw the fractal into the offscreen buffer, applying growth and ripple effects
  function drawFractal() {
  pg.background(0, 0, 0);
  if (failed) {
    fill(0, 0, 0);
    textSize(24);
    textAlign(CENTER, CENTER);
    text("Too many symbols to draw; try a smaller preset or fewer iterations",
         width / 2, height / 2);
    return;
  }

  // Compute the elapsed time since the start of the growth animation
  const t = animMs / 1000;
  const elapsed = (animMs - startMs) / 1000;


  // Growth progress, eased so it starts fast and settles
  const g = constrain(elapsed / growSeconds, 0, 1);
  const eased = 1 - pow(1 - g, 3);
  const n = floor(eased * segCount);

  // Ripples fade in as the drawing finishes, so growth looks clean
  const amp = (rippleAmp + A.bass * bassRipple) * g;
  const pulse = 1 + A.beat * beatPulse + A.bass * 0.02;
  const cx = width / 2, cy = height / 2;

  // Draw the segments with warping and color based on position
  pg.strokeWeight(1.5);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
   warp(segs[j] * scl + offX, segs[j + 1] * scl + offY, t, amp, g);
    const x1 = cx + (rx - cx) * pulse, y1 = cy + (ry - cy) * pulse;
    warp(segs[j + 2] * scl + offX, segs[j + 3] * scl + offY, t, amp, g);
    const x2 = cx + (rx - cx) * pulse, y2 = cy + (ry - cy) * pulse;
    const pos = i / segCount;            
    pg.stroke(pos * 255, 255, 0);        
    pg.line(x1, y1, x2, y2);
  }
}

// Render the shader with the fractal texture and audio parameters
function renderShader() {
   shader(sh);
  sh.setUniform("uTex", pg);
  sh.setUniform("uTime", animMs / 1000);
  sh.setUniform("uRes", [width, height]);
  sh.setUniform("uBass", A.bass);
  sh.setUniform("uMid", A.mid); 
  sh.setUniform("uTreble", A.treble);
  sh.setUniform("uBeat", A.beat);
  noStroke();
  rect(0, 0, width, height);
  resetShader();
}

// Draw the UI text overlay
function drawUI() {
  const p = presets[currentKey];
  ui.clear();
  ui.noStroke();
  ui.fill(255);
  ui.textSize(16);
  ui.textAlign(LEFT, TOP);

  // Display messages about the current preset and controls
  if (failed) ui.text("This preset exceeds the drawing limit.", 10, 40);
  ui.text(`${currentKey}: ${p.name}  (iterations: ${p.iterations})`, 10, 18);
  ui.text("Press 1-9 to select a preset, click to add an iteration, SPACE to replay", 10, height - 30);
  ui.text("1-9 preset, click: +iteration, SPACE: replay, M: mic, X: stop audio", 10, height - 50);
  if (paused) ui.text("PAUSED (press P to resume)", width / 2 - 10, 18);
  if (statusMessage) ui.text(statusMessage, 10, height - 52);

  image(ui, -width / 2, -height / 2, width, height);
}

// Warp a point based on mouse position and ripple effect
function warp(x, y, t, amp, g) {
  const ox = x, oy = y;

  // Ripple effect based on sine and cosine waves
  x += sin(oy * rippleScale + t * rippleFreq) * amp;
  y += cos(ox * rippleScale + t * rippleFreq * 0.87) * amp;

  // Mouse interaction: push points away from the cursor
  const dx = ox - mouseX, dy = oy - mouseY;
  const d2 = dx * dx + dy * dy;
  if (d2 < mouseRadius * mouseRadius && d2 > 0.01) {
    const d = sqrt(d2);
    const k = 1 - d / mouseRadius;          // 1 at cursor, 0 at the edge
    const push = k * k * mouseStrength * g; // soft falloff
    x += (dx / d) * push;
    y += (dy / d) * push;
  }

  rx = x; ry = y;
}

// Expand the axiom by applying the rules
function build(p) {
  let s = p.axiom;
  for (let n = 0; n < p.iterations; n++) {
    if (expandedLength(s, p) > maxSymbols) return null;
    const next = [];
    for (const c of s) next.push(p.rules[c] ?? c);
    s = next.join("");
  }
  return s;
}

// Compute the length of the expanded string without actually building it
function expandedLength(sentence, p) {
  let length = 0;
  for (const c of sentence) {
    length += (p.rules[c] ?? c).length;
    if (length > maxSymbols) return length;
  }
  return length;
}

// Turtle interpreter: calls cb for each line segment
function walk(sentence, p, cb) {
  let x = 0, y = 0, a = 0;
  const turn = radians(p.angle);
  const stack = [];

  // Iterate through the sentence and interpret each character
  for (const c of sentence) {
    if (p.draws.includes(c)) {
      const nx = x + cos(a);
      const ny = y + sin(a);
      cb(x, y, nx, ny);
      x = nx; y = ny;
    } else if (c === "+") a += turn;
    else if (c === "-") a -= turn;
    else if (c === "[") stack.push([x, y, a]);
    else if (c === "]") [x, y, a] = stack.pop();
  }
}

// Preset selection via number keys from 1-9
function keyPressed() {
  if (presets[key]) {
    currentKey = key;
    statusMessage = "";
    rebuild();
  } else if (key === " ") {
    rebuild();
    return false; // prevent scrolling
  }  else if (key === "m" || key === "M") { // mic
    startMic();
  } else if (key === "x" || key === "X") { // stop audio
    stopAudio();
  } else if (key === "p" || key === "P") {
    togglePause();
  }
}

// Click to add an iteration (wraps around at 9)
function mousePressed() {
if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return; // ignore clicks outside the canvas

// Increment the iteration count for the current preset, wrapping around at 9
  const p = presets[currentKey];
  if (p.iterations >= 9) {
    p.iterations = 1;
    statusMessage = "";
  } else if (expandedLength(currentSentence, p) > maxSymbols) {
    p.iterations = 1;
    statusMessage = "Detail limit reached; restarting at iteration 1";
  } else {
    p.iterations++;
    statusMessage = "";
  }
  rebuild();
}

// Toggle pause/resume of the animation and audio
function togglePause() {
  paused = !paused;
  if (audioEl) {
    if (paused) audioEl.pause();
    else audioEl.play();
  }
}