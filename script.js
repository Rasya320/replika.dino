/* script.js
   Replika Dino - Canvas
   Fitur:
   - Rintangan bervariasi (box, spike, fly)
   - Powerups (shield, slow, double)
   - Background variatif (clouds, mountains, day/night)
   - Score + Highscore (localStorage)
   - Kesulitan bertambah seiring waktu
   - Game Over saat nabrak, tekan E untuk restart
   - Pause dengan P, Restart tombol UI juga tersedia
*/

/* ========== INIT CANVAS & UI ========== */
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

function setCanvasSize(){
  const rect = canvas.getBoundingClientRect();
  // default logical size
  const w = 920;
  const h = 260;
  canvas.width = w;
  canvas.height = h;
}
setCanvasSize();

const SCORE_E = document.getElementById('score');
const HIGH_E = document.getElementById('highscore');
const POWER_E = document.getElementById('power');
const SOUND_TOGGLE = document.getElementById('soundToggle') || { checked: true };
const BTN_RESTART = document.getElementById('btnRestart');

let highscore = Number(localStorage.getItem('dino_high') || 0);
HIGH_E.textContent = highscore;

/* ========== GAME STATE ========== */
const state = {
  running: true,
  paused: false,
  gameOver: false,
  tick: 0,
  speed: 5,
  baseSpeed: 5,
  gravity: 0.85,
  score: 0,
  spawnCooldown: 0,
  spawnInterval: 90,
  obstacles: [],
  powerups: [],
  particles: [],
  clouds: [],
  mountains: [],
  day: true,
  dayTimer: 0,
  dayInterval: 1800 // frames to toggle day/night
};

/* palette */
const palette = {
  skyDayTop: '#dff6ff',
  skyDayBot: '#9fd9fb',
  skyNightTop: '#071428',
  skyNightBot: '#032036',
  ground: '#0b1222',
  uiGlass: 'rgba(255,255,255,0.03)',
  powerShield: '#7dd3fc',
  powerSlow: '#93c5fd',
  powerDouble: '#99f6e4',
  obstacle: '#0f172a',
  cloud: '#fff'
};

/* player */
const player = {
  x: 72,
  y: canvas.height - 24 - 42,
  w: 42,
  h: 42,
  vy: 0,
  jumpPower: -14,
  onGround: true,
  sliding: false,
  shieldTimer: 0,
  slowTimer: 0,
  doubleTimer: 0
};

/* tiny sound helper using WebAudio */
const AudioCtx = (window.AudioContext || window.webkitAudioContext) ? new (window.AudioContext || window.webkitAudioContext)() : null;
function beep(freq=440, duration=0.06, type='sine', vol=0.02){
  if (!AudioCtx || !SFX.enabled) return;
  try {
    const now = AudioCtx.currentTime;
    const o = AudioCtx.createOscillator();
    const g = AudioCtx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g); g.connect(AudioCtx.destination);
    o.start(now);
    o.stop(now + duration);
  } catch(e) { /* ignore if blocked */ }
}
const SFX = { enabled: true };

/* wire UI toggles */
SFX.enabled = SOUND_TOGGLE.checked;
if (SOUND_TOGGLE && SOUND_TOGGLE.addEventListener) SOUND_TOGGLE.addEventListener('change', e=> SFX.enabled = e.target.checked );
BTN_RESTART && BTN_RESTART.addEventListener('click', () => restart(true));

/* ========== UTILS ========== */
function rand(min, max){ return Math.random() * (max - min) + min; }
function randInt(min, max){ return Math.floor(rand(min, max+1)); }
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }
function rectIntersect(ax,ay,aw,ah,bx,by,bw,bh){
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/* ========== BACKGROUND SETUP ========== */
(function initBG(){
  for (let i=0;i<5;i++){
    state.clouds.push({ x: i*180 + randInt(-60,60), y: randInt(18,80), size: randInt(24,58), speed: rand(0.2,0.7) });
  }
  for (let i=0;i<4;i++){
    state.mountains.push({ x: i*300, h: randInt(40,100), speed: rand(0.05,0.16) });
  }
})();

/* ========== SPAWN ENTITIES ========== */
function spawnObstacle(){
  const r = Math.random();
  if (r < 0.5){
    // cactus/box
    const h = randInt(18,56);
    const w = randInt(12,30);
    state.obstacles.push({ type:'box', x: canvas.width + 20, y: canvas.height - 24 - h, w, h, passed:false });
  } else if (r < 0.8){
    // slab
    const w = randInt(36,80);
    const h = randInt(18,36);
    state.obstacles.push({ type:'box', x: canvas.width + 20, y: canvas.height - 24 - h, w, h, passed:false });
  } else if (r < 0.93){
    // spike
    const base = randInt(20,40);
    const h = randInt(12,28);
    state.obstacles.push({ type:'spike', x: canvas.width + 20, y: canvas.height - 24, base, h, passed:false });
  } else {
    // fly (bird)
    const h = randInt(18,30);
    const y = canvas.height - 24 - randInt(60,120);
    state.obstacles.push({ type:'fly', x: canvas.width + 20, y, w:36, h, frame:0, passed:false });
  }
}

function spawnPowerup(){
  const pool = ['shield','slow','double'];
  const kind = pool[randInt(0,pool.length-1)];
  state.powerups.push({ kind, x: canvas.width + randInt(40,160), y: canvas.height - 24 - randInt(40,130), size:18, wobble:Math.random()*Math.PI*2 });
}

/* ========== PARTICLES ========== */
function emitParticles(x,y,color,count=8){
  for (let i=0;i<count;i++){
    state.particles.push({ x, y, vx: rand(-2,2), vy: rand(-4,-1), life: randInt(18,44), size: rand(1,3), color });
  }
}

/* ========== INPUT ========== */
const keys = {};
window.addEventListener('keydown', e=>{
  if (e.code === 'Space' || e.key === 'ArrowUp') { keys.jump = true; e.preventDefault(); }
  if (e.key === 'ArrowDown') keys.down = true;
  if (e.key.toLowerCase() === 'p') { togglePause(); }
  if (e.key.toLowerCase() === 'e' && state.gameOver) { restart(true); }
  if (e.key.toLowerCase() === 'r') { restart(true); }
});
window.addEventListener('keyup', e=>{
  if (e.code === 'Space' || e.key === 'ArrowUp') keys.jump = false;
  if (e.key === 'ArrowDown') keys.down = false;
});

/* ========== UPDATE LOOP ========== */
function update(){
  if (!state.running) return;
  if (state.paused) { draw(); return; }

  state.tick++;

  // difficulty scaling over time
  if (state.tick % 300 === 0){
    state.speed += 0.3;
  }

  // day/night toggle
  state.dayTimer++;
  if (state.dayTimer > state.dayInterval){
    state.day = !state.day;
    state.dayTimer = 0;
  }

  // spawn logic
  if (state.spawnCooldown <= 0){
    spawnObstacle();
    if (Math.random() < 0.14) spawnObstacle();
    if (Math.random() < 0.07) spawnPowerup();
    state.spawnCooldown = Math.max(48, state.spawnInterval - Math.floor(state.score/120));
  } else state.spawnCooldown--;

  // player physics
  if ((keys.jump || keys.space) && player.onGround && !player.sliding && !state.gameOver){
    player.vy = player.jumpPower;
    player.onGround = false;
    beep(520,0.06,'sine',0.02);
    emitParticles(player.x + player.w/2, player.y + player.h, '#fff', 6);
  }

  // sliding
  player.sliding = !!keys.down && !player.onGround;

  // gravity
  if (!player.onGround){
    player.vy += state.gravity * (player.slowTimer > 0 ? 0.5 : 1);
    player.y += player.vy;
    const groundY = canvas.height - 24 - player.h;
    if (player.y >= groundY){
      player.y = groundY;
      player.vy = 0;
      player.onGround = true;
    }
  }

  // obstacles move and collision
  for (let i = state.obstacles.length -1; i>=0; i--){
    const ob = state.obstacles[i];
    const spd = state.speed * (ob.type === 'fly' ? 1.2 : 1) * (player.slowTimer > 0 ? 0.5 : 1);
    ob.x -= spd;

    // mark passed for scoring
    const obRight = ob.x + (ob.w || ob.base || 20);
    if (!ob.passed && obRight < player.x){
      ob.passed = true;
      state.score += player.doubleTimer > 0 ? 4 : 2;
      emitParticles(player.x+player.w/2, player.y+player.h/2, '#fcd34d', 6);
    }

    // collision box
    let box = getObstacleBox(ob);
    if (rectIntersect(player.x, player.y, player.w, player.h, box.x, box.y, box.w, box.h) && !state.gameOver){
      if (player.shieldTimer > 0){
        player.shieldTimer = 0;
        beep(220,0.05,'square',0.02);
        state.obstacles.splice(i,1);
        emitParticles(box.x, box.y, palette.powerShield, 14);
      } else {
        // game over
        die();
        return;
      }
    }

    if (ob.x + 200 < 0) state.obstacles.splice(i,1);
  }

  // powerups move & pickup
  for (let i = state.powerups.length -1; i>=0; i--){
    const p = state.powerups[i];
    p.x -= state.speed * 0.9;
    p.wobble += 0.06;
    if (rectIntersect(player.x, player.y, player.w, player.h, p.x - p.size/2, p.y - p.size/2, p.size, p.size)){
      applyPowerup(p.kind);
      emitParticles(p.x, p.y, '#7dd3fc', 12);
      beep(660,0.08,'sine',0.02);
      state.powerups.splice(i,1);
    }
    if (p.x + 40 < 0) state.powerups.splice(i,1);
  }

  // particles update
  for (let i = state.particles.length -1; i>=0; i--){
    const pr = state.particles[i];
    pr.x += pr.vx;
    pr.y += pr.vy;
    pr.vy += 0.25;
    pr.life--;
    if (pr.life <= 0) state.particles.splice(i,1);
  }

  // timers decrease
  if (player.shieldTimer > 0) player.shieldTimer--;
  if (player.slowTimer > 0) player.slowTimer--;
  if (player.doubleTimer > 0) player.doubleTimer--;

  // update score continuous
  state.score += player.doubleTimer > 0 ? 0.8 : 0.5;
  SCORE_E.textContent = Math.floor(state.score);

  // update highscore
  if (Math.floor(state.score) > highscore){
    highscore = Math.floor(state.score);
    HIGH_E.textContent = highscore;
    localStorage.setItem('dino_high', highscore);
  }
}

/* helper to compute obstacle box */
function getObstacleBox(ob){
  if (ob.type === 'box'){
    return { x: ob.x, y: ob.y, w: ob.w, h: ob.h };
  } else if (ob.type === 'spike'){
    return { x: ob.x, y: ob.y - ob.h, w: ob.base || 20, h: ob.h };
  } else if (ob.type === 'fly'){
    return { x: ob.x, y: ob.y, w: ob.w, h: ob.h };
  } else {
    return { x: ob.x, y: ob.y, w: ob.w || 20, h: ob.h || 20 };
  }
}

/* apply powerup effect */
function applyPowerup(kind){
  POWER_E.textContent = kind.toUpperCase();
  if (kind === 'shield') player.shieldTimer = 600;
  if (kind === 'slow') player.slowTimer = 600;
  if (kind === 'double') player.doubleTimer = 900;
  setTimeout(()=> {
    if (player.shieldTimer <= 0 && player.slowTimer <= 0 && player.doubleTimer <= 0) POWER_E.textContent = '—';
  }, 2000);
}

/* ========== DRAW ========== */
function draw(){
  // canvas clear + sky
  if (state.day){
    const g = ctx.createLinearGradient(0,0,0,canvas.height);
    g.addColorStop(0, palette.skyDayTop);
    g.addColorStop(1, palette.skyDayBot);
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(0,0,0,canvas.height);
    g.addColorStop(0, palette.skyNightTop);
    g.addColorStop(1, palette.skyNightBot);
    ctx.fillStyle = g;
  }
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // background mountains
  ctx.save();
  ctx.globalAlpha = state.day ? 0.14 : 0.44;
  ctx.fillStyle = state.day ? '#114066' : '#02111a';
  for (let m of state.mountains){
    m.x -= state.speed * m.speed * 0.04;
    if (m.x < -400) m.x = canvas.width + randInt(20,80);
    ctx.beginPath();
    ctx.moveTo(m.x, canvas.height - 24);
    ctx.lineTo(m.x + 110, canvas.height - 24 - m.h);
    ctx.lineTo(m.x + 260, canvas.height - 24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // clouds / stars
  if (state.day){
    for (let c of state.clouds){
      c.x -= c.speed;
      if (c.x + c.size < -60) c.x = canvas.width + randInt(20,160);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.size*0.52,0,Math.PI*2);
      ctx.arc(c.x + c.size*0.6, c.y+6, c.size*0.43,0,Math.PI*2);
      ctx.arc(c.x - c.size*0.5, c.y+4, c.size*0.36,0,Math.PI*2);
      ctx.fill();
    }
  } else {
    // stars
    ctx.save();
    ctx.fillStyle = '#fff';
    for (let i=0;i<80;i++){
      const sx = (i*73 + state.tick*0.5) % canvas.width;
      const sy = (i*41 + 23) % (canvas.height/2);
      const a = 0.4 + Math.sin((state.tick + i) * 0.02) * 0.5;
      ctx.globalAlpha = a;
      ctx.fillRect(sx, sy, 1.3, 1.3);
    }
    ctx.restore();
  }

  // ground strip
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, canvas.height - 24, canvas.width, 24);
  // dashed ground pattern
  const dashW = 24;
  for (let x = (state.tick * state.speed * 0.6) % (dashW * 2) * -1; x < canvas.width + dashW; x += dashW * 2){
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, canvas.height - 24, dashW, 6);
  }

  // obstacles
  for (let ob of state.obstacles) drawObstacle(ob);

  // powerups
  for (let p of state.powerups) drawPowerup(p);

  // particles
  for (let pr of state.particles){
    ctx.globalAlpha = clamp(pr.life/30, 0, 1);
    ctx.fillStyle = pr.color;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, pr.size, 0, Math.PI*2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // player
  drawPlayer();

  // HUD on canvas (subtle)
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(canvas.width - 160, 8, 150, 34);
  ctx.fillStyle = '#e6eef8';
  ctx.font = '14px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('Score: ' + Math.floor(state.score), canvas.width - 18, 28);
  ctx.restore();

  // if paused overlay
  if (state.paused){
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = '20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', canvas.width/2, canvas.height/2);
    ctx.restore();
  }

  // if game over overlay handled separately
  if (state.gameOver) drawGameOverOverlay();
}

/* draw obstacle helper */
function drawObstacle(ob){
  if (ob.type === 'box'){
    ctx.fillStyle = palette.obstacle;
    roundRect(ctx, ob.x, ob.y, ob.w, ob.h, 6, true);
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    ctx.fillRect(ob.x+2, ob.y+ob.h-6, ob.w-4, 3);
  } else if (ob.type === 'spike'){
    ctx.fillStyle = palette.obstacle;
    ctx.beginPath();
    ctx.moveTo(ob.x, ob.y);
    ctx.lineTo(ob.x + ob.base/2, ob.y - ob.h);
    ctx.lineTo(ob.x + ob.base, ob.y);
    ctx.closePath();
    ctx.fill();
  } else if (ob.type === 'fly'){
    ob.frame += 0.2;
    const flap = Math.sin(ob.frame) * 6;
    ctx.fillStyle = '#111827';
    // body
    ctx.fillRect(ob.x + 8, ob.y + 6, ob.w - 12, ob.h - 6);
    // wing
    ctx.beginPath();
    ctx.moveTo(ob.x + 8, ob.y + 8);
    ctx.lineTo(ob.x - flap, ob.y + 2);
    ctx.lineTo(ob.x + 8, ob.y + 14);
    ctx.fill();
  }
}

/* draw powerup */
function drawPowerup(p){
  p.wobble += 0.05;
  const wy = Math.sin(p.wobble) * 4;
  const x = p.x;
  const y = p.y + wy;
  if (p.kind === 'shield'){
    ctx.beginPath();
    ctx.strokeStyle = palette.powerShield;
    ctx.lineWidth = 3;
    ctx.arc(x, y, p.size/1.2, 0, Math.PI*2);
    ctx.stroke();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = palette.powerShield;
    ctx.fill();
    ctx.globalAlpha = 1;
  } else if (p.kind === 'slow'){
    ctx.fillStyle = palette.powerSlow;
    ctx.fillRect(x - p.size/1.2, y - p.size/1.2, p.size*1.4, p.size*1.4);
  } else if (p.kind === 'double'){
    ctx.fillStyle = palette.powerDouble;
    ctx.beginPath();
    ctx.arc(x, y, p.size/1.1, 0, Math.PI*2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(x-2, y-6, 3, 3);
}

/* draw player */
function drawPlayer(){
  ctx.save();
  if (player.shieldTimer > 0){
    ctx.fillStyle = palette.powerShield;
    ctx.globalAlpha = 0.16 + Math.sin(state.tick * 0.2) * 0.04;
    ctx.beginPath();
    ctx.ellipse(player.x + player.w/2, player.y + player.h/2, player.w * 1.2, player.h * 1.2, 0,0,Math.PI*2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = '#0f172a';
  roundRect(ctx, player.x, player.y, player.w, player.h, 6, true);

  // eye & pupil
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(player.x + player.w - 12, player.y + 12, 4, 0, Math.PI*2);
  ctx.fill();
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(player.x + player.w - 10, player.y + 12, 2, 0, Math.PI*2);
  ctx.fill();

  // mouth line
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(player.x + 8, player.y + player.h - 10);
  ctx.lineTo(player.x + 18, player.y + player.h - 8);
  ctx.stroke();

  ctx.restore();
}

/* roundRect handy */
function roundRect(ctx,x,y,w,h,r,fill){
  if (typeof r === 'undefined') r = 6;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) ctx.fill();
}

/* ========== GAME OVER / RESTART ========== */
function die(){
  beep(160,0.12,'square',0.03);
  state.running = true;
  state.paused = false;
  state.gameOver = true;
  state.running = false; // stop update loop progression
  draw(); // draw once more to reflect final state
  // overlay and instruct to press E
  drawGameOverOverlay();
}

function drawGameOverOverlay(){
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#ff6b6b';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('GAME OVER', canvas.width/2, canvas.height/2 - 12);
  ctx.fillStyle = '#fff';
  ctx.font = '16px monospace';
  ctx.fillText('Tekan "E" untuk coba lagi', canvas.width/2, canvas.height/2 + 18);
  ctx.restore();
}

/* restart (true = full restart) */
function restart(full=false){
  // reinitialize many things
  state.obstacles = [];
  state.powerups = [];
  state.particles = [];
  state.score = 0;
  state.tick = 0;
  state.speed = state.baseSpeed;
  state.spawnCooldown = 0;
  state.spawnInterval = 90;
  state.running = true;
  state.paused = false;
  state.gameOver = false;
  player.y = canvas.height - 24 - player.h;
  player.vy = 0;
  player.onGround = true;
  player.shieldTimer = 0;
  player.slowTimer = 0;
  player.doubleTimer = 0;
  POWER_E.textContent = '—';
  SCORE_E.textContent = '0';
  requestAnimationFrame(loop);
}

/* pause toggle */
function togglePause(){
  if (state.gameOver) return;
  state.paused = !state.paused;
  if (!state.paused) requestAnimationFrame(loop);
}

/* ========== MAIN LOOP ========== */
function loop(){
  if (state.gameOver){ draw(); return; }
  update();
  draw();
  if (state.running && !state.paused) requestAnimationFrame(loop);
}

/* start initial obstacles */
for (let i=0;i<2;i++) spawnObstacle();
requestAnimationFrame(loop);

/* ========== EXTRAS: expose debug & autosave ========== */
window.__DINO = { state, restart, spawnObstacle, spawnPowerup };

/* autosave highscore every few seconds */
setInterval(()=> localStorage.setItem('dino_high', highscore), 3000);

/* tiny guard: ensure E restarts when game over */
window.addEventListener('keydown', e=>{
  if (e.key.toLowerCase() === 'e' && state.gameOver) restart(true);
});

/* ensure sound pref respected */
SOUND_TOGGLE && SOUND_TOGGLE.addEventListener && SOUND_TOGGLE.addEventListener('change', (ev)=>{
  SFX.enabled = !!ev.target.checked;
});

/* end of script.js */