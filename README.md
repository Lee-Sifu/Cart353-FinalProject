# Cart353-FinalProject
This is the final project for Cart 353

An interactive, audio-reactive L-system visualizer built with p5.js, WebGL and the Web Audio API. Classic fractals grow across the canvas, are colored by a GLSL fragment shader, and move with the bass, mids, treble and beats of live or recorded sound. Each preset is an axiom plus rewriting rules, expanded string by string. A turtle interpreter turns the final string into line segments (forward, turn, and push/pop for branches). The segments are cached, so the string is only expanded when the preset or iteration count changes, not every frame.
The fractal is drawn into a hidden 2D p5.Graphics buffer using data colors instead of real colors: red holds the position along the path and green holds line coverage. A fragment shader reads that buffer and turns the position into color with a cosine palette. It also adds a glow by blurring nearby pixels. For procedural animation, I had a growth animation reveal the fractal along its path with easing, a position-based ripple warp keeps connected segments joined and a mouse repel effect pushes points away from the cursor.
The Web Audio API, I used a AnalyserNode reading the frequency spectrum from the microphone or a loaded audio file. The code splits it into bass, mid and treble bands and applies auto-gain and fast-attack, slow-release smoothing. It also runs a simple beat detector on the bass.

# Main key inputs
Number keys 1-9 switch between presets, and mouse clicking adds another iteration of detail.

Space bar to replay

P for pause and resume the screen.

M for mic 

X to stop audio