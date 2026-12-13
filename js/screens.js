import * as save from './save.js';
import * as audio from './audio.js';
import { starsFor } from './levels.js';
import { SHOPS, shopById, useShop } from './shops.js';
import { startGame } from './game.js';
import { createMenuScene } from './scene.js';

const app = document.getElementById('app');
const lockHtml = () => shopIcons.lock ? `<img src="${shopIcons.lock}" alt="Locked">` : failed ? '🔒' : ''; // blank until the low-poly icon is drawn, so no emoji flashes first
let failed = false; // 3D icons unavailable: fall back to emoji
const shopIcons = {}; // shop id -> food icon (data URL) for the menu card
const curShop = () => shopById(save.get().shop);
// A shop is open once level 10 (the end of the main run; 11-13 are bonus puddle levels) of the one before it has been passed.
const shopUnlocked = i => {
  if (i === 0) return true;
  const prev = SHOPS[i - 1];
  return !!prev.levels && save.shop(prev.id).stars[Math.min(10, prev.levels.length)] > 0;
};

const HOW_TO = [
  { icons: '🚗💬', title: 'Customers arrive', text: 'A car pulls up and shows its order above it.' },
  { icons: '🥤🍔🍟', title: 'Make items', text: 'Tap a machine (soda machine, grill, fryer) to start making. Wait for the progress bar, then tap it again to pick up.' },
  { icons: '1️⃣2️⃣3️⃣', title: 'Fill a tray', text: 'Tap a numbered tray on the window to set down what you carry. When it matches the order exactly, press that number at the bottom to send it.' },
  { icons: '🗑️😡', title: 'Mistakes', text: 'Wrong item? Tap the 🗑️ bin. Tap a tray with empty hands to pick its items back up. Don\'t keep customers waiting or they drive off angry.' }
];

const screens = { menu, levels, gameplay, results, endlessOver };
let teardown = null;

export function go(name, arg) {
  if (teardown) { teardown(); teardown = null; }
  app.innerHTML = '';
  audio.duckMusic(name === 'results' || name === 'endlessOver');
  screens[name](arg);
}

function el(html, cls = 'screen') {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  app.appendChild(d);
  return d;
}

const on = (root, sel, fn) => root.querySelector(sel).addEventListener('click', fn);

function menu() {
  const s = el(`
    <canvas class="menu-bg"></canvas>
    <h1 class="title">DRIVE<br>THRU</h1>
    <div class="shop-pick">
      <button class="round-btn" id="prevShop" aria-label="Previous restaurant">‹</button>
      <div class="shop-card"></div>
      <button class="round-btn" id="nextShop" aria-label="Next restaurant">›</button>
    </div>
    <button class="btn yellow big" id="play">PLAY</button>
    <button class="round-btn" id="how" aria-label="How to play">?</button>`, 'screen menu');
  const card = s.querySelector('.shop-card'), play = s.querySelector('#play');
  const prevB = s.querySelector('#prevShop'), nextB = s.querySelector('#nextShop');
  let bg = s.querySelector('.menu-bg'), bgTimer = 0, menuScene = null;
  // Leaving the menu must stop the live backdrop (and any pending start) so nothing keeps rendering during play.
  teardown = () => { clearTimeout(bgTimer); if (menuScene) menuScene.stop(); menuScene = null; };
  let idx = Math.max(0, SHOPS.indexOf(curShop()));
  if (!shopUnlocked(idx)) idx = 0;
  const iconHtml = (sh, open) => !open ? lockHtml() : shopIcons[sh.id] ? `<img src="${shopIcons[sh.id]}" alt="">` : failed ? sh.icon : ''; // the in-game food icon once the shop's 3D scene has drawn it
  const render = (delay = 150) => {
    const sh = SHOPS[idx], open = shopUnlocked(idx);
    card.innerHTML = `<span class="shop-icon">${iconHtml(sh, open)}</span><b>${sh.name}</b><span class="sub">${
      !open ? `Beat ${SHOPS[idx - 1].name} to unlock` : sh.levels ? '' : 'Coming soon'}</span>`;
    play.disabled = !open || !sh.levels;
    prevB.disabled = idx === 0;
    nextB.disabled = idx === SHOPS.length - 1;
    if (open) save.set({ shop: sh.id });
    // Live, blurred 3D room of the selected shop behind the menu (a lost WebGL canvas can't be reused, so each shop gets a fresh one).
    bg.classList.toggle('locked', !open);
    clearTimeout(bgTimer);
    bgTimer = setTimeout(() => {
      if (menuScene) menuScene.stop();
      menuScene = null;
      const fresh = document.createElement('canvas');
      fresh.className = bg.className;
      bg.replaceWith(fresh);
      bg = fresh;
      try {
        menuScene = createMenuScene(bg, sh);
        if (!shopIcons.lock) shopIcons.lock = menuScene.icon('lock');
        if (open && sh.menuItem && !shopIcons[sh.id]) shopIcons[sh.id] = menuScene.icon(sh.menuItem);
        if (SHOPS[idx] === sh) card.querySelector('.shop-icon').innerHTML = iconHtml(sh, open);
      } catch (e) { failed = true; card.querySelector('.shop-icon').innerHTML = iconHtml(sh, open); }
    }, delay);
  };
  // Hidden dev unlock: tap the title 5 times to open every shop and level.
  let titleTaps = 0;
  s.querySelector('.title').addEventListener('click', () => {
    if (++titleTaps < 5) return;
    titleTaps = 0;
    for (const sh of SHOPS) if (sh.levels) {
      const p = save.shop(sh.id), n = sh.levels.length;
      p.highestUnlocked = n;
      p.stars[n] = p.stars[n] || 1;
    }
    save.set({});
    render();
  });
  prevB.addEventListener('click', () => cloudSwap(() => { idx--; render(0); }));
  nextB.addEventListener('click', () => cloudSwap(() => { idx++; render(0); }));
  render();
  on(s, '#play', () => go('levels'));
  on(s, '#how', howTo);
}

// Cloud puffs cover the screen, the map is swapped behind them, then they burst apart.
function cloudSwap(swap, slow) {
  if (document.querySelector('.clouds')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return swap();
  const c = document.createElement('div');
  c.className = slow ? 'clouds slow' : 'clouds';
  const [jitter, cover, hold, part] = slow ? [110, 430, 120, 560] : [60, 240, 60, 350];
  const COLS = 4, ROWS = 7;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const p = document.createElement('i');
    const px = (x + .5) / COLS, py = (y + .5) / ROWS;
    p.style.cssText = `left:${px * 100}%;top:${py * 100}%;--dx:${(px - .5) * 70}vw;--dy:${(py - .5) * 45}vh;--d:${Math.round(Math.random() * jitter)}ms`;
    c.appendChild(p);
  }
  document.body.appendChild(c);
  setTimeout(() => {
    swap();
    // Queued after the new room is built, so the puffs only part once it is ready.
    setTimeout(() => {
      c.classList.add('out');
      setTimeout(() => c.remove(), part);
    }, hold);
  }, cover);
}

const startLevel = level => cloudSwap(() => go('gameplay', level), true);

function howTo() {
  let page = 0;
  const m = el(`
    <div class="card">
      <button class="close" aria-label="Close">✕</button>
      <div class="icons"></div>
      <h3></h3>
      <p></p>
      <div class="endless-hint">∞ Endless mode: serve customers until you miss 3.</div>
      <div class="dots"></div>
      <div class="nav">
        <button class="btn" id="back">Back</button>
        <button class="btn yellow" id="next">Next</button>
      </div>
    </div>`, 'modal');
  const back = m.querySelector('#back');
  const next = m.querySelector('#next');
  const close = () => m.remove();
  const render = () => {
    const p = HOW_TO[page];
    m.querySelector('.icons').textContent = p.icons;
    m.querySelector('h3').textContent = p.title;
    m.querySelector('p').textContent = p.text;
    m.querySelector('.dots').textContent = HOW_TO.map((_, i) => (i === page ? '●' : '○')).join(' ');
    back.disabled = page === 0;
    next.textContent = page === HOW_TO.length - 1 ? 'Done' : 'Next';
  };
  back.addEventListener('click', () => { page--; render(); });
  next.addEventListener('click', () => (page === HOW_TO.length - 1 ? close() : (page++, render())));
  on(m, '.close', close);
  render();
}

function levels() {
  const shop = curShop(), LEVELS = shop.levels, MAX = LEVELS.length;
  const { highestUnlocked, bestMoney, stars } = save.shop(shop.id);
  const starRow = n => '★'.repeat(stars[n] || 0) + `<span class="off">${'★'.repeat(3 - (stars[n] || 0))}</span>`;
  const best = shop.endless ? save.endless(shop.id) : null;
  const s = el(`<h2>${shop.name}</h2><div class="grid"></div><button class="btn" id="back">Back</button>`, 'screen levels');
  const grid = s.querySelector('.grid');
  grid.style.gridTemplateRows = `repeat(${Math.ceil(MAX / 3)}, 1fr)`;
  for (let n = 1; n <= MAX; n++) {
    const done = n < highestUnlocked || (n === MAX && bestMoney[n] > 0);
    const isCurrent = n === highestUnlocked && !done;
    const locked = n > highestUnlocked;
    const b = document.createElement('button');
    b.className = 'tile ' + (locked ? 'locked' : isCurrent ? 'current' : 'done');
    b.disabled = locked;
    b.innerHTML = locked
      ? `<span class="num">${lockHtml()}</span><span class="sub">Level ${n}</span>`
      : done
        ? `<span class="num">${n}</span><span class="sub starrow">${starRow(n)}</span>`
        : `<span class="num">${n}</span><span class="sub">Goal $${LEVELS[n - 1].goal}</span>`;
    if (!locked) b.addEventListener('click', () => startLevel(n));
    grid.appendChild(b);
  }
  if (MAX % 3 === 2) grid.appendChild(s.querySelector('#back')); // fills the empty last cell of the grid
  // Endless mode: always open, pinned under the title.
  if (best) {
    const b = document.createElement('button');
    b.className = 'tile endless';
    b.innerHTML = `<span class="num">∞ ENDLESS</span><span class="sub">${best.bestMoney ? `Best $${best.bestMoney} · ${best.bestServed} orders` : ''}</span>`;
    b.addEventListener('click', () => startLevel('endless'));
    grid.before(b);
  }
  on(s, '#back', () => go('menu'));
}

function gameplay(level) {
  useShop(curShop());
  const endless = level === 'endless';
  teardown = startGame(app, endless ? 0 : level, curShop().levels, {
    exit: () => go('levels'),
    restart: () => startLevel(level),
    finish: r => go(r.endless ? 'endlessOver' : 'results', r)
  }, { endless });
}

function endlessOver({ money, served, wave }) {
  const shop = curShop();
  const old = { ...save.endless(shop.id) };
  const beat = save.recordEndless(shop.id, money, served, wave);
  const row = (label, v, prev, isNew, fmt = x => x) =>
    `<div class="best-row"><span>${label}</span><b>${fmt(v)}</b>${isNew ? '<em class="new-best">New best!</em>' : `<small>Best ${fmt(prev)}</small>`}</div>`;
  const s = el(`
    <h2>Shop Closed!</h2>
    <div class="stats endless-stats">
      ${row('Money', money, old.bestMoney, beat.money, x => '$' + x)}
      ${row('Orders', served, old.bestServed, beat.served)}
    </div>
    <div class="stack">
      <button class="btn yellow wide" id="again">Play Again</button>
      <button class="btn wide" id="levels">Level Select</button>
      <button class="btn wide" id="menu">Main Menu</button>
    </div>`, 'screen center fail');
  on(s, '#again', () => startLevel('endless'));
  on(s, '#levels', () => go('levels'));
  on(s, '#menu', () => go('menu'));
}

function results({ level, pass, money, served, lost }) {
  const shop = curShop(), LEVELS = shop.levels, MAX = LEVELS.length;
  const goal = LEVELS[level - 1].goal;
  const stars = pass ? starsFor(money, LEVELS[level - 1]) : 0;
  if (pass) save.completeLevel(shop.id, level, money, MAX, stars);
  const unlocked = pass && level === MAX && SHOPS[SHOPS.indexOf(shop) + 1];
  const hasNext = pass && level < MAX;
  const s = el(pass ? `
    <h2>Level Complete!</h2>
    <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
    <div class="stats">Earnings: $${money}<br>Goal: $${goal}<br>Orders served: ${served}<br>Orders lost: ${lost}</div>
    ${level === MAX ? `<p>You finished every shift! 🎉${unlocked ? `<br>${unlocked.icon} ${unlocked.name} unlocked!` : ''}</p>` : ''}
    <div class="stack">
      ${hasNext ? '<button class="btn yellow wide" id="next">Next Level</button>' : ''}
      <button class="btn green wide" id="again">Replay</button>
      <button class="btn wide" id="levels">Level Select</button>
    </div>` : `
    <h2>Shift Over</h2>
    <div class="stats">Earnings: $${money}<br>Goal: $${goal}<br>Orders served: ${served}<br>Orders lost: ${lost}</div>
    <div class="stack">
      <button class="btn yellow wide" id="again">Try Again</button>
      <button class="btn wide" id="levels">Level Select</button>
    </div>`, 'screen center' + (pass ? '' : ' fail'));
  if (hasNext) on(s, '#next', () => startLevel(level + 1));
  on(s, '#again', () => startLevel(level));
  on(s, '#levels', () => go('levels'));
}
