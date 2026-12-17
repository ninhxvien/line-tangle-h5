import { validateProfileName, RESCUE_COIN_COST } from './player.mjs';
import { svgIcon } from './ui-icons.mjs';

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

const artWrap = (src, alt) => {
  const w = el('div', 'popup-art-wrap');
  w.append(img(src, alt, 'popup-art'));
  return w;
};

export function createPopupManager({ audio } = {}) {
  const panel = document.querySelector('#game-panel');
  let generation = 0;
  let dismissHandler = null;
  let liveLifeEls = null;

  const sfx = name => audio?.playSfx?.(name);

  function closePopup(after, reason = 'dismiss') {
    if (!panel?.open || panel.dataset.closing) return;
    const token = ++generation;
    panel.dataset.closing = String(token);
    sfx('popupClose');
    liveLifeEls = null;
    const finish = () => {
      if (panel.dataset.closing !== String(token)) return;
      delete panel.dataset.closing;
      panel.classList.remove('is-closing');
      panel.close(reason);
      after?.();
    };
    panel.classList.add('is-closing');
    setTimeout(finish, 245);
  }

  panel.addEventListener('cancel', e => {
    e.preventDefault();
    if (panel.dataset.locked === '1') return;
    const cb = dismissHandler; dismissHandler = null;
    closePopup(cb, 'cancel');
  });

  panel.querySelector('.popup-close').addEventListener('click', () => {
    if (panel.dataset.locked === '1') return;
    const cb = dismissHandler; dismissHandler = null;
    closePopup(cb, 'close');
  });

  function openPanel({ title, kind = 'notice', content, actions = [], locked = false, onDismiss }) {
    const wasOpen = Boolean(panel.open && !panel.dataset.closing);
    generation++;
    delete panel.dataset.closing;
    panel.classList.remove('is-closing');
    panel.dataset.kind = kind;
    panel.dataset.locked = locked ? '1' : '0';
    dismissHandler = onDismiss || null;
    liveLifeEls = null;

    panel.querySelector('.popup-close-form').hidden = locked;
    panel.querySelector('#panel-title').textContent = title;

    const body = panel.querySelector('.panel-body');
    body.replaceChildren(typeof content === 'string' ? el('p', 'popup-note', content) : content);

    const bar = panel.querySelector('.panel-actions');
    bar.replaceChildren();
    for (const a of actions) {
      const btn = el('button', `plush-action ${a.tone || 'green'}`);
      btn.type = 'button';
      btn.disabled = Boolean(a.disabled);
      if (a.icon) btn.append(svgIcon(a.icon, 18));
      btn.append(el('span', '', a.label));
      btn.addEventListener('click', () => {
        sfx('uiClick');
        if (a.keepOpen) a.act?.();
        else { dismissHandler = null; closePopup(() => a.act?.(), 'action'); }
      });
      bar.append(btn);
    }

    if (!wasOpen) {
      sfx('popupOpen');
      panel.showModal();
    }
  }

  function buildToggles(settings, onToggle) {
    const row = el('div', 'settings-orbs');
    for (const [key, label, iconOn, iconOff] of [
      ['sound', 'Sound', 'soundOn', 'soundOff'],
      ['music', 'Music', 'musicOn', 'musicOff'],
      ['vibration', 'Vibrate', 'vibrateOn', 'vibrateOff'],
      ['darkMode', 'Dark', 'moon', 'sun'],
    ]) {
      const col = el('div', 'settings-orb-col');
      const btn = el('button', 'settings-orb');
      btn.type = 'button';
      const sync = on => {
        btn.setAttribute('aria-pressed', String(on));
        btn.replaceChildren(svgIcon(on ? iconOn : iconOff, 22));
      };
      sync(Boolean(settings[key]));
      btn.addEventListener('click', () => { sync(onToggle(key)); sfx('uiClick'); });
      col.append(btn, el('span', '', label));
      row.append(col);
    }
    return row;
  }

  function confirmLifeLoss(actionLabel, onConfirm, onCancel) {
    const box = el('div', 'popup-story');
    box.append(artWrap('assets/icon_heart.png', 'Heart'), el('p', 'popup-note', 'Leaving now will cost 1 heart!'));
    openPanel({
      title: 'Lose a Heart?',
      kind: 'confirm-life',
      content: box,
      onDismiss: onCancel,
      actions: [
        { label: `Yes, ${actionLabel}`, tone: 'red', act: onConfirm },
        { label: 'Keep Untangling', icon: 'play', tone: 'green', act: onCancel },
      ],
    });
  }

  return {
    openPanel,
    closePopup,
    isOpen: () => Boolean(panel?.open && !panel.dataset.closing),
    updateLiveLifeText(disp) {
      if (!liveLifeEls || !panel?.open || panel.dataset.kind !== 'lives') return;
      liveLifeEls.main.textContent = disp.unlimited ? `Unlimited (${disp.sub})` : `${disp.lives} / 5 Hearts`;
      liveLifeEls.sub.textContent = disp.isFull ? 'Hearts are full!' : `Next heart in ${disp.sub}`;
    },
    openPausePopup({ levelLabel, settings, moves, unlimited, onToggle, onResume, onRestart, onHome }) {
      const frag = document.createDocumentFragment();
      const head = el('div', 'popup-hero-row');
      head.append(img('assets/hero_butterfly.png', ''), el('div', 'popup-badge-pill', levelLabel));
      const tray = el('div', 'popup-tray');
      tray.append(buildToggles(settings, onToggle));
      frag.append(head, tray);
      const pair = el('div', 'pause-pair');
      const rBtn = el('button', 'plush-action blue');
      rBtn.type = 'button'; rBtn.append(svgIcon('retry', 17), el('span', '', 'Restart'));
      rBtn.addEventListener('click', () => {
        sfx('uiClick');
        if (moves > 0 && !unlimited) confirmLifeLoss('Restart', onRestart, () => this.openPausePopup({ levelLabel, settings, moves, unlimited, onToggle, onResume, onRestart, onHome }));
        else { dismissHandler = null; closePopup(onRestart); }
      });
      const hBtn = el('button', 'plush-action blue');
      hBtn.type = 'button'; hBtn.append(svgIcon('home', 17), el('span', '', 'Home'));
      hBtn.addEventListener('click', () => {
        sfx('uiClick');
        if (moves > 0 && !unlimited) confirmLifeLoss('Go Home', onHome, () => this.openPausePopup({ levelLabel, settings, moves, unlimited, onToggle, onResume, onRestart, onHome }));
        else { dismissHandler = null; closePopup(onHome); }
      });
      pair.append(rBtn, hBtn);
      frag.append(pair);
      openPanel({ title: 'Paused', kind: 'pause', content: frag, onDismiss: onResume, actions: [{ label: 'Resume', icon: 'play', tone: 'green', act: onResume }] });
    },
    openSettingsPopup({ settings, currentLevel, maxLevel, onToggle, onToggleFps, onJumpLevel, onResetProgress }) {
      const frag = document.createDocumentFragment();
      const head = el('div', 'popup-hero-row');
      head.append(img('assets/icon_settings.png', ''), el('div', 'popup-badge-pill', 'Audio & Theme'));
      const tray1 = el('div', 'popup-tray');
      tray1.append(buildToggles(settings, onToggle));
      const extra = el('div', 'popup-tray');
      const row1 = el('div', 'settings-row');
      const fpsBtn = el('button', 'mini-btn', settings.showFps ? 'FPS: ON' : 'FPS: OFF');
      fpsBtn.type = 'button';
      fpsBtn.addEventListener('click', () => { fpsBtn.textContent = onToggleFps() ? 'FPS: ON' : 'FPS: OFF'; sfx('uiClick'); });

      const select = document.createElement('select');
      for (let i = 1; i <= maxLevel; i++) {
        const o = document.createElement('option');
        o.value = String(i); o.textContent = `Level ${i}`;
        if (i === currentLevel) o.selected = true;
        select.append(o);
      }
      const goBtn = el('button', 'mini-btn', 'Play');
      goBtn.type = 'button';
      goBtn.addEventListener('click', () => { dismissHandler = null; closePopup(() => onJumpLevel(Number(select.value) || 1)); });
      row1.append(fpsBtn, select, goBtn);

      let armed = false;
      const resetBtn = el('button', 'mini-btn warn', 'Reset Progress');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', () => {
        if (!armed) { armed = true; resetBtn.textContent = 'Tap Again to Confirm'; return; }
        dismissHandler = null; closePopup(onResetProgress);
      });
      extra.append(row1, resetBtn);
      frag.append(head, tray1, extra);
      openPanel({ title: 'Settings', kind: 'settings', content: frag, actions: [{ label: 'Done', tone: 'green' }] });
    },
    openWinPopup({ levelLabel, patternName, moves, mistakes, awarded, firstCompletion, isLastLevel, onNext, onHome }) {
      const box = el('div', 'popup-story');
      const stars = el('div', 'popup-stars');
      const count = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
      for (let i = 0; i < 3; i++) stars.append(svgIcon('star', i === 1 ? 30 : 23, `ui-svg p-star${i < count ? '' : ' off'}`));
      const kpis = el('div', 'popup-kpi-grid');
      const k1 = el('div', 'popup-kpi'); k1.append(el('strong', '', String(moves)), el('span', '', 'Total Moves'));
      const k2 = el('div', 'popup-kpi'); k2.append(el('strong', '', mistakes === 0 ? 'Perfect' : `${mistakes} Bump${mistakes > 1 ? 's' : ''}`), el('span', '', 'Accuracy'));
      kpis.append(k1, k2);
      const pill = el('div', 'popup-coin-pill');
      pill.append(img('assets/icon_coin.png', 'Coins'), el('span', '', `+${awarded} COINS`));
      box.append(
        artWrap('assets/icon_trophy.png', 'Victory'),
        stars,
        el('div', 'popup-badge-pill', `${levelLabel} · ${patternName}`),
        kpis,
        pill,
        el('p', 'popup-sub', firstCompletion ? 'First completion reward!' : 'Replay bonus')
      );
      openPanel({
        title: 'Well Done!',
        kind: 'win',
        locked: true,
        content: box,
        actions: [
          { label: isLastLevel ? 'Back to Home' : 'Next Level', icon: isLastLevel ? 'home' : 'play', tone: 'green', act: isLastLevel ? onHome : onNext },
          ...(isLastLevel ? [] : [{ label: 'Home', icon: 'home', tone: 'blue', act: onHome }]),
        ],
      });
    },
    openLosePopup({ levelLabel, freeRescueLeft, coins, onRescueFree, onRescueCoins, onRetry, onHome }) {
      const box = el('div', 'popup-story');
      box.append(
        artWrap('assets/icon_heart.png', 'Hearts'),
        el('div', 'popup-badge-pill', levelLabel),
        el('p', 'popup-note', 'No hearts left!'),
        el('p', 'popup-sub', 'Clear top ribbons crossing over blocked lines first.'),
        el('p', 'popup-sub', `Balance: ${coins.toLocaleString()} Coins`)
      );
      openPanel({
        title: 'Out of Hearts',
        kind: 'lose',
        locked: true,
        content: box,
        actions: [
          freeRescueLeft
            ? { label: 'Continue (+2 Hearts · FREE)', icon: 'play', tone: 'green', act: onRescueFree }
            : { label: `Continue · ${RESCUE_COIN_COST} Coins`, icon: 'play', tone: 'amber', disabled: coins < RESCUE_COIN_COST, act: onRescueCoins },
          { label: 'Retry (-1 Heart)', icon: 'retry', tone: 'blue', act: onRetry },
          { label: 'Home', icon: 'home', tone: 'red', act: onHome },
        ],
      });
    },
    openDailyPopup({ status, onClaim, onPlayDaily }) {
      const box = el('div', 'popup-story');
      const head = el('div', 'popup-hero-row');
      head.append(img('assets/icon_gift.png', 'Daily Gift'), el('div', 'popup-badge-pill', `Streak · ${status.streak} Day${status.streak === 1 ? '' : 's'}`));
      const grid = el('div', 'daily-grid');
      status.rewards.forEach((amt, idx) => {
        const cell = el('div', 'daily-cell');
        if (idx === status.dayIndex && status.canClaim) cell.classList.add('current');
        else if (idx < (status.streak % 7)) cell.classList.add('claimed');
        cell.append(el('span', '', `Day ${idx + 1}`), img('assets/icon_coin.png', ''), el('b', '', `+${amt}`));
        grid.append(cell);
      });
      box.append(head, grid, el('p', 'popup-sub', status.canClaim ? `Claim +${status.rewards[status.dayIndex]} Coins today!` : 'Daily bonus claimed · Try today\'s Extra Hard board!'));
      const actions = [];
      if (status.canClaim) actions.push({ label: `Claim +${status.rewards[status.dayIndex]}`, tone: 'amber', act: onClaim });
      actions.push({ label: 'Play Daily Puzzle', icon: 'play', tone: 'green', act: onPlayDaily });
      openPanel({ title: 'Daily Challenge', kind: 'daily', content: box, actions });
    },
    openLivesPopup({ display, coins, onRefill, onOpenShop }) {
      const box = el('div', 'popup-story');
      const tray = el('div', 'popup-tray');
      const row = el('div', 'popup-life-row');
      for (let i = 0; i < 5; i++) {
        row.append(img('assets/icon_heart.png', '', (!display.unlimited && i >= display.lives) ? 'off' : ''));
      }
      const main = el('p', 'popup-note', display.unlimited ? `Unlimited (${display.sub})` : `${display.lives} / 5 Hearts`);
      const sub = el('p', 'popup-sub', display.isFull ? 'Hearts are full!' : `Next heart in ${display.sub}`);
      tray.append(row, main, sub);
      liveLifeEls = { main, sub };
      box.append(artWrap('assets/icon_heart.png', 'Hearts'), tray);
      const actions = !display.isFull && !display.unlimited
        ? [{ label: 'Refill Full · 150 Coins', tone: 'green', disabled: coins < 150, act: onRefill }, { label: 'Open Shop', icon: 'shop', tone: 'amber', act: onOpenShop }]
        : [{ label: 'Great!', tone: 'green' }];
      openPanel({ title: 'Hearts', kind: 'lives', content: box, actions });
    },
    openProfilePopup({ player, stats, onSaveName }) {
      const box = el('div', 'popup-story');
      const input = document.createElement('input');
      input.className = 'popup-input'; input.value = player.name; input.maxLength = 24;
      const err = el('p', 'popup-sub', ''); err.style.color = '#dc2626';
      const kpis = el('div', 'popup-kpi-grid');
      const k1 = el('div', 'popup-kpi'); k1.append(el('strong', '', `${stats.completed}/${stats.totalLevels}`), el('span', '', 'Puzzles Solved'));
      const k2 = el('div', 'popup-kpi'); k2.append(el('strong', '', `${stats.unlocked}/${stats.catalogTotal}`), el('span', '', 'Gallery Art'));
      kpis.append(k1, k2);
      const meter = el('div', 'popup-meter');
      const fill = el('i'); fill.style.width = `${Math.round((stats.completed / Math.max(1, stats.totalLevels)) * 100)}%`;
      meter.append(fill);
      box.append(artWrap('assets/hero_butterfly.png', 'Profile'), input, err, kpis, meter);
      openPanel({
        title: 'Crafter Profile',
        kind: 'profile',
        content: box,
        actions: [{
          label: 'Save Name',
          tone: 'green',
          keepOpen: true,
          act: () => {
            const c = validateProfileName(input.value);
            if (!c.valid) { err.textContent = c.error; return; }
            onSaveName(c.value); closePopup();
          },
        }],
      });
    },
  };
}
