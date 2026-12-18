import { GAME_CONFIG } from './config.mjs';
import { nextUncompleted, isLevelUnlocked } from './flow-state.mjs';
import { SHOP_ITEMS, FREE_COIN_COOLDOWN_MS, formatCountdownMMSS } from './player.mjs';
import { svgIcon } from './ui-icons.mjs';
import { classifyDifficulty } from './core/tangle-sim.mjs';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const img = (src, alt = '', cls = '') => {
  const i = document.createElement('img');
  i.src = src;
  i.alt = alt;
  if (cls) i.className = cls;
  return i;
};

function dockIconSvg(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', '24');
  s.setAttribute('height', '24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('fill', 'currentColor');
  if (id === 'home') {
    p.setAttribute('d', 'M3.5 11.2L12 4l8.5 7.2a1 1 0 0 1-.65 1.76H18.5V19a1.5 1.5 0 0 1-1.5 1.5h-3.2v-4.8a1.8 1.8 0 0 0-3.6 0v4.8H7A1.5 1.5 0 0 1 5.5 19v-6.04H4.15a1 1 0 0 1-.65-1.76z');
  } else if (id === 'daily') {
    p.setAttribute('d', 'M7 2a1 1 0 0 1 1 1v1h8V3a1 1 0 1 1 2 0v1h1a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h1V3a1 1 0 0 1 1-1zm12 8H5v9h14v-9zM7 12h2v2H7v-2zm4 0h2v2h-2v-2zm4 0h2v2h-2v-2zm-8 4h2v2H7v-2zm4 0h2v2h-2v-2z');
  } else if (id === 'toys') {
    p.setAttribute('d', 'M12 2.4l2.85 5.78 6.38.93-4.62 4.5 1.09 6.35L12 16.96l-5.7 3 1.09-6.35-4.62-4.5 6.38-.93L12 2.4z');
  } else {
    p.setAttribute('d', 'M19.43 12.98a7.8 7.8 0 0 0 .05-.98 7.8 7.8 0 0 0-.05-.98l2.11-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.4 7.4 0 0 0-1.69-.98l-.38-2.65A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1a.49.49 0 0 0-.61.22l-2 3.46a.5.5 0 0 0 .12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65a.5.5 0 0 0-.12.64l2 3.46a.5.5 0 0 0 .61.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.05.24.25.42.49.42h4c.24 0 .44-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1a.49.49 0 0 0 .61-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z');
  }
  s.append(p);
  return s;
}

function buildLogoEmblem() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 44 44');
  s.setAttribute('width', '38');
  s.setAttribute('height', '38');
  s.setAttribute('class', 'lt-brand-emblem');
  s.innerHTML = `
    <circle cx="22" cy="22" r="17" fill="none" stroke="#8A5E3C" stroke-width="3.2" stroke-dasharray="42 14" stroke-linecap="round"/>
    <path d="M10 26 C16 14, 24 30, 34 16" fill="none" stroke="#F08C1A" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M10 18 C18 30, 26 14, 34 26" fill="none" stroke="#4D8BFF" stroke-width="3.2" stroke-linecap="round"/>
    <circle cx="34" cy="16" r="4" fill="#F08C1A"/>
    <circle cx="10" cy="26" r="4" fill="#4D8BFF"/>
  `;
  return s;
}

function buildDock({ activeTab, dailyCanClaim, onSwitchTab }) {
  const nav = el('nav', 'bottom-dock');
  const tabs = [
    ['home', 'Home'],
    ['daily', 'Daily Challenge'],
    ['toys', 'Collection'],
    ['shop', 'Settings'],
  ];
  for (const [id, label] of tabs) {
    const btn = el('button', `dock-tab${activeTab === id ? ' active' : ''}`);
    btn.type = 'button';
    const icoWrap = el('span', 'dock-ico-pill');
    icoWrap.append(dockIconSvg(id));
    if (id === 'daily' && dailyCanClaim) icoWrap.append(el('span', 'dock-red-dot'));
    btn.append(icoWrap, el('span', 'dock-lbl', label));
    btn.addEventListener('click', () => onSwitchTab(id));
    nav.append(btn);
  }
  return nav;
}

function formatTodayLabel() {
  const d = new Date();
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

function inlineSvg(kind, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('aria-hidden', 'true');
  if (kind === 'flame') {
    s.innerHTML = '<path d="M12.5 2c1.8 3.6 5.5 5.8 5.5 10.5a6 6 0 1 1-12 0c0-2.6 1.3-4.9 2.7-6.6.2 1.8 1.3 2.8 2.4 3-.3-2.4.2-4.6 1.4-6.9z" fill="#F97316"/><path d="M12 10.5c1 1.8 2.8 3 2.8 5.2a2.8 2.8 0 1 1-5.6 0c0-1.4.6-2.5 1.4-3.4.2.9.7 1.4 1.4 1.5-.1-1.1-.1-2.1 0-3.3z" fill="#FDE047"/>';
  } else if (kind === 'shield') {
    s.innerHTML = '<path d="M12 2.5L4.5 5.6v5.8c0 5.1 3.2 9.4 7.5 10.6 4.3-1.2 7.5-5.5 7.5-10.6V5.6L12 2.5z" fill="#94A3B8" stroke="#475569" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 5.2l5 2.1v4.1c0 3.7-2.2 6.8-5 7.8-2.8-1-5-4.1-5-7.8V7.3l5-2.1z" fill="#CBD5E1"/><text x="12" y="15.5" text-anchor="middle" font-size="9.5" font-weight="900" fill="#334155">100</text>';
  } else if (kind === 'crown') {
    s.innerHTML = '<path d="M3 17l1.8-9 4.7 4 2.5-6 2.5 6 4.7-4L21 17H3z" fill="#F59E0B" stroke="#B45309" stroke-width="1.4" stroke-linejoin="round"/><rect x="3" y="18" width="18" height="2.6" rx="1.3" fill="#D97706"/>';
  }
  return s;
}

export function renderHome({ root, player, dailyStatus, lifeDisplay, actions }) {
  const body = el('div', 'home-body');

  // Top streak pill matching v1_55s.png
  const topRow = el('div', 'home-top-strip');
  const streakPill = el('button', 'streak-pill');
  streakPill.type = 'button';
  streakPill.append(inlineSvg('flame', 19), el('strong', '', String(Math.max(1, dailyStatus.streak || 1))));
  streakPill.addEventListener('click', actions.onProfile);

  const resGroup = el('div', 'home-mini-res');
  const lifeChip = el('button', 'mini-res-chip');
  lifeChip.type = 'button';
  const lStrong = el('strong', '', lifeDisplay.label);
  const lSmall = el('small', '', lifeDisplay.sub);
  lifeChip.append(img('assets/icon_heart.png', 'Hearts', 'mr-img'), lStrong);
  lifeChip.addEventListener('click', actions.onLives);

  const coinChip = el('button', 'mini-res-chip');
  coinChip.type = 'button';
  coinChip.append(img('assets/icon_coin.png', 'Coins', 'mr-img'), el('strong', '', Number(player.coins).toLocaleString()));
  coinChip.addEventListener('click', () => actions.onSwitchTab('shop'));
  resGroup.append(lifeChip, coinChip);
  topRow.append(streakPill, resGroup);

  // Two warm terracotta-peach feature cards side-by-side matching v1_55s.png!
  const cards = el('div', 'home-feature-cards');

  const cLevels = el('button', 'feature-card');
  cLevels.type = 'button';
  const shieldArt = el('div', 'fc-art');
  shieldArt.append(inlineSvg('shield', 68));
  cLevels.append(
    el('strong', 'fc-title', 'Levels Map'),
    el('small', 'fc-sub', `${player.progress.completed.length}/${GAME_CONFIG.totalLevels} Clear`),
    shieldArt,
    el('span', 'fc-btn is-tan', 'View Levels')
  );
  cLevels.addEventListener('click', actions.onOpenLevels);

  const cDaily = el('button', 'feature-card');
  cDaily.type = 'button';
  const trophyArt = el('div', 'fc-art');
  trophyArt.append(img('assets/icon_trophy.png', 'Daily Trophy'));
  cDaily.append(
    el('strong', 'fc-title', 'Daily Challenge'),
    el('small', 'fc-sub', formatTodayLabel()),
    trophyArt,
    el('span', 'fc-btn is-green', 'Start')
  );
  if (dailyStatus.canClaim) cDaily.append(el('span', 'badge-dot'));
  cDaily.addEventListener('click', () => actions.onSwitchTab('daily'));

  cards.append(cLevels, cDaily);

  // Clean horizontal Line Tangle Brand + Level X + Difficulty label matching v1_55s.png!
  const nextLvl = nextUncompleted(player.progress);
  const diff = classifyDifficulty(nextLvl, nextLvl >= 20 ? 24 : 10);
  const brand = el('div', 'home-brand-block');
  const titleRow = el('div', 'lt-brand-row');
  titleRow.append(buildLogoEmblem(), el('span', 'lt-brand-text', 'Line Tangle'));
  const lvlText = el('div', 'home-level-orange', `Level ${nextLvl}`);
  brand.append(titleRow, lvlText);
  if (diff) {
    const dEl = el('div', `home-diff-text${diff === 'NIGHTMARE' ? ' is-nm' : ''}`, diff === 'NIGHTMARE' ? 'Nightmare' : 'Hard');
    brand.append(dEl);
  }

  // Iconic emerald green Play pill CTA matching v1_55s.png!
  const playBtn = el('button', 'play-cta');
  playBtn.type = 'button';
  playBtn.append(el('span', '', 'Play'));
  playBtn.addEventListener('click', () => actions.onPlayLevel(nextLvl));

  body.append(topRow, cards, brand, playBtn);
  root.replaceChildren(body, buildDock({ activeTab: 'home', dailyCanClaim: dailyStatus.canClaim, onSwitchTab: actions.onSwitchTab }));
  return { updateLife(d) { lStrong.textContent = d.label; lSmall.textContent = d.sub; } };
}

export function renderDaily({ root, player, dailyStatus, actions }) {
  const scroll = el('div', 'sub-scroll daily-screen-body');
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0..Sun=6
  const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const clearedDays = Math.min(daysInMonth, dailyStatus.streak || 0);

  const trophyBox = el('div', 'daily-trophy-hero');
  trophyBox.append(img('assets/icon_trophy.png', 'Monthly Trophy'));

  const progRow = el('div', 'daily-prog-row');
  const bar = el('div', 'daily-prog-bar');
  const fill = el('div', 'daily-prog-fill');
  fill.style.width = `${Math.max(14, Math.round((clearedDays / daysInMonth) * 100))}%`;
  fill.textContent = String(clearedDays);
  bar.append(fill);
  progRow.append(bar, el('span', 'daily-prog-max', String(daysInMonth)));

  const mHead = el('div', 'daily-month-title', monthLabel);
  const dowRow = el('div', 'daily-cal-grid is-dow');
  for (const d of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) dowRow.append(el('span', '', d));

  const grid = el('div', 'daily-cal-grid');
  for (let i = 0; i < firstDow; i++) grid.append(el('span', 'cal-empty', ''));
  for (let d = 1; d <= daysInMonth; d++) {
    const cls = d === today ? 'cal-day is-today' : d < today ? 'cal-day is-past' : 'cal-day is-future';
    const cell = el('button', cls, String(d));
    cell.type = 'button';
    cell.disabled = d > today;
    cell.addEventListener('click', () => actions.onPlayDaily());
    grid.append(cell);
  }

  const ctaWrap = el('div', 'daily-cta-wrap');
  const startBtn = el('button', 'play-cta is-compact', 'Start Challenge');
  startBtn.type = 'button';
  startBtn.addEventListener('click', actions.onPlayDaily);
  ctaWrap.append(startBtn);

  if (dailyStatus.canClaim) {
    const bonusBtn = el('button', 'daily-bonus-link', `🎁 Claim Daily +${dailyStatus.rewards[dailyStatus.dayIndex]} Coins`);
    bonusBtn.type = 'button';
    bonusBtn.addEventListener('click', actions.onClaimDaily);
    ctaWrap.append(bonusBtn);
  }

  scroll.append(trophyBox, progRow, mHead, dowRow, grid, ctaWrap);
  root.replaceChildren(scroll, buildDock({ activeTab: 'daily', dailyCanClaim: dailyStatus.canClaim, onSwitchTab: actions.onSwitchTab }));
  return { updateLife() {} };
}

export function renderToys({ root, player, levels, subTab = 'collection', dailyStatus, actions }) {
  const scroll = el('div', 'sub-scroll');
  const seg = el('div', 'seg-tabs');
  const cBtn = el('button', subTab === 'collection' ? 'active' : '', 'Collection');
  cBtn.type = 'button';
  cBtn.addEventListener('click', () => actions.onSwitchSubTab('collection'));
  const lBtn = el('button', subTab === 'levels' ? 'active' : '', `Levels (${player.progress.completed.length}/${levels.length})`);
  lBtn.type = 'button';
  lBtn.addEventListener('click', () => actions.onSwitchSubTab('levels'));
  seg.append(cBtn, lBtn);
  scroll.append(seg);

  if (subTab === 'collection') {
    // Personal Best 3-card row matching v1_sheet2 row 1 col 2!
    scroll.append(el('h3', 'col-sec-title', 'Personal Best'));
    const pbGrid = el('div', 'pb-grid');
    for (const [node, val, lbl] of [
      [inlineSvg('flame', 30), String(Math.max(1, dailyStatus?.streak || 1)), 'Active Streak'],
      [inlineSvg('crown', 30), String(player.progress.completed.length), 'Levels Clear'],
      [img('assets/icon_coin.png', 'Coins', 'pb-img'), Number(player.coins).toLocaleString(), 'Total Coins'],
    ]) {
      const card = el('div', 'pb-card');
      const wrap = el('span', 'pb-ico');
      wrap.append(node);
      card.append(wrap, el('strong', '', val), el('small', '', lbl));
      pbGrid.append(card);
    }
    scroll.append(pbGrid);

    // Medals / Unlocked Art 3-column grid matching v1_sheet2!
    scroll.append(el('h3', 'col-sec-title', `Medals & Gallery (${player.progress.unlockedItems.length}/${GAME_CONFIG.catalog.length})`));
    const unlocked = new Set(player.progress.unlockedItems);
    const grid = el('div', 'medal-grid');
    for (const item of GAME_CONFIG.catalog) {
      const ok = unlocked.has(item.id);
      const card = el('div', `medal-card${ok ? ' unlocked' : ''}`);
      card.append(el('div', 'medal-ico', ok ? item.icon : '🏅'), el('strong', '', item.label), el('small', '', `Lv.${item.firstLevel}`));
      grid.append(card);
    }
    scroll.append(grid);
  } else {
    const done = new Set(player.progress.completed);
    const nextLvl = nextUncompleted(player.progress);
    const grid = el('div', 'levels-grid');
    for (const entry of levels) {
      const ok = isLevelUnlocked(player.progress, entry.level);
      const isDone = done.has(entry.level);
      const cls = isDone ? 'done' : entry.level === nextLvl ? 'current' : ok ? '' : 'locked';
      const btn = el('button', `lvl-btn ${cls}`);
      btn.type = 'button';
      btn.disabled = !ok;
      if (ok) {
        btn.append(el('span', '', String(entry.level)));
        if (isDone) btn.append(svgIcon('star', 11, 'ui-svg lvl-star'));
      } else {
        btn.append(svgIcon('lock', 15));
      }
      btn.addEventListener('click', () => actions.onPlayLevel(entry.level));
      grid.append(btn);
    }
    scroll.append(grid);
  }
  root.replaceChildren(scroll, buildDock({ activeTab: 'toys', dailyCanClaim: dailyStatus?.canClaim, onSwitchTab: actions.onSwitchTab }));
  return { updateLife() {} };
}

export function renderShop({ root, player, lifeDisplay, dailyStatus, now = Date.now(), actions }) {
  const scroll = el('div', 'sub-scroll');
  scroll.append(el('h3', 'col-sec-title', 'Settings'));

  // Native-style Settings card matching v1_sheet2 row 1 col 4!
  const setCard = el('div', 'settings-group-card');
  for (const [key, label, icon] of [
    ['sound', 'Sound', 'soundOn'],
    ['vibration', 'Haptics', 'vibrateOn'],
    ['music', 'Music', 'musicOn'],
    ['darkMode', 'Dark Mode', 'moon'],
  ]) {
    const row = el('div', 'vs-row');
    const left = el('div', 'vs-left');
    left.append(svgIcon(icon, 18, 'ui-svg vs-ico'), el('span', '', label));
    const sw = el('button', `vs-switch${player.settings[key] ? ' on' : ''}`);
    sw.type = 'button';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', String(Boolean(player.settings[key])));
    sw.append(el('i', 'vs-knob'));
    sw.addEventListener('click', () => {
      const next = Boolean(actions.onToggleSetting(key));
      sw.classList.toggle('on', next);
      sw.setAttribute('aria-checked', String(next));
    });
    row.append(left, sw);
    setCard.append(row);
  }
  scroll.append(setCard);

  // Quick Jump Level & FPS
  const toolsCard = el('div', 'settings-group-card is-pad');
  const jumpRow = el('div', 'settings-row');
  const select = document.createElement('select');
  const curLvl = nextUncompleted(player.progress);
  for (let i = 1; i <= GAME_CONFIG.totalLevels; i++) {
    const o = document.createElement('option');
    o.value = String(i); o.textContent = `Jump to Level ${i}`;
    if (i === curLvl) o.selected = true;
    select.append(o);
  }
  const goBtn = el('button', 'mini-btn', 'Play');
  goBtn.type = 'button';
  goBtn.addEventListener('click', () => actions.onPlayLevel(Number(select.value) || 1));
  jumpRow.append(select, goBtn);
  toolsCard.append(jumpRow);
  scroll.append(toolsCard);

  // Cozy Shop section
  scroll.append(el('h3', 'col-sec-title', `Cozy Shop · ${Number(player.coins).toLocaleString()} Coins`));
  const list = el('div', 'shop-list');
  let freeBtn = null;
  const tagMap = {
    unlimited_15m: { text: 'POPULAR', cls: 'amber' },
    free_coins: { text: 'FREE', cls: '' },
  };
  for (const item of Object.values(SHOP_ITEMS)) {
    const card = el('div', 'shop-card');
    if (tagMap[item.id]) card.append(el('span', `shop-card-tag ${tagMap[item.id].cls}`, tagMap[item.id].text));
    const info = el('div');
    info.append(el('h3', '', item.title), el('p', '', item.desc));
    const btn = el('button', `shop-buy-btn${item.cost > 0 ? ' is-coin' : ''}`);
    btn.type = 'button';
    if (item.id === 'free_coins') {
      freeBtn = btn;
      const elapsed = now - (player.lastFreeCoinAt || 0);
      const cd = player.lastFreeCoinAt > 0 && elapsed >= 0 && elapsed < FREE_COIN_COOLDOWN_MS;
      btn.disabled = cd;
      btn.textContent = cd ? formatCountdownMMSS(FREE_COIN_COOLDOWN_MS - elapsed) : `FREE +${GAME_CONFIG.freeCoinAmount}`;
    } else if (item.id === 'refill_lives') {
      btn.textContent = lifeDisplay.isFull ? 'Full' : `${item.cost} Coins`;
      btn.disabled = lifeDisplay.isFull || player.coins < item.cost;
    } else {
      btn.textContent = `${item.cost} Coins`;
      btn.disabled = player.coins < item.cost;
    }
    btn.addEventListener('click', () => actions.onBuy(item.id));
    card.append(img(item.icon, item.title), info, btn);
    list.append(card);
  }
  scroll.append(list);

  root.replaceChildren(scroll, buildDock({ activeTab: 'shop', dailyCanClaim: dailyStatus?.canClaim, onSwitchTab: actions.onSwitchTab }));
  return {
    updateLife(d, t = Date.now()) {
      if (freeBtn) {
        const elapsed = t - (player.lastFreeCoinAt || 0);
        const cd = player.lastFreeCoinAt > 0 && elapsed >= 0 && elapsed < FREE_COIN_COOLDOWN_MS;
        freeBtn.disabled = cd;
        freeBtn.textContent = cd ? formatCountdownMMSS(FREE_COIN_COOLDOWN_MS - elapsed) : `FREE +${GAME_CONFIG.freeCoinAmount}`;
      }
    },
  };
}

export async function playCurtainTransition(taskFn) {
  const curtain = document.querySelector('#curtain');
  if (!curtain) { await taskFn(); return; }
  curtain.classList.add('active');
  await new Promise(r => setTimeout(r, 130));
  await taskFn();
  await new Promise(r => requestAnimationFrame(() => setTimeout(r, 25)));
  curtain.classList.remove('active');
}
