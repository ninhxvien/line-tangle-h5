import { GAME_CONFIG } from './config.mjs';
import { buildLevelList, newProgress, nextUncompleted, completeLevel } from './flow-state.mjs';
import {
  RESCUE_COIN_COST,
  calendarDayKey,
  loadPlayer,
  savePlayer,
  syncLives,
  computeLifeDisplay,
  spendLife,
  grantCoins,
  spendCoins,
  getDailyStatus,
  claimDaily,
  buyShopItem,
} from './player.mjs';
import { createAudio } from './audio.mjs';
import { createBoardAdapter } from './board-adapter.mjs';
import { createPopupManager } from './popup-ui.mjs';
import { renderHome, renderShop, renderToys, playCurtainTransition } from './flow-ui.mjs';
import { loadTangleDataset, getTangleLevel, getDailyTangleLevel } from './core/level-data.mjs';

async function boot() {
  document.title = GAME_CONFIG.title;
  window.__gameSplash?.setProgress(35, 'Loading 100 string-art boards…');
  const dataset = await loadTangleDataset();
  window.__gameSplash?.setProgress(82, 'Preparing silky 3D threads…');

  const levels = buildLevelList(GAME_CONFIG.totalLevels);
  let player = loadPlayer();
  const persist = () => savePlayer(player);

  const audio = createAudio(player.settings);
  const popups = createPopupManager({ audio });
  const screens = {
    home: document.querySelector('#screen-home'),
    shop: document.querySelector('#screen-shop'),
    toys: document.querySelector('#screen-toys'),
    play: document.querySelector('#screen-play'),
  };

  let activeScreen = 'home';
  let toysSubTab = 'levels';
  let activeView = null;
  let activeEntry = null;
  let freeHintsLeft = GAME_CONFIG.freeHintsPerLevel;

  const hudHearts = Array.from(document.querySelectorAll('#hud-hearts .heart-ico'));
  const hudLevelPill = document.querySelector('#hud-level-pill');
  const hudDiff = document.querySelector('#hud-diff-badge');
  const hudName = document.querySelector('#hud-pattern-name');
  const hudFill = document.querySelector('#hud-progress-fill');
  const hudFps = document.querySelector('#hud-fps');
  const hudZoomTip = document.querySelector('#hud-zoom-tip');
  const btnHint = document.querySelector('#btn-hint');
  const hintBadge = document.querySelector('#hint-badge');
  const btnZoomFit = document.querySelector('#btn-zoom-fit');
  const zoomLabel = document.querySelector('#zoom-label');

  function applyTheme() {
    document.body.classList.toggle('theme-dark', Boolean(player.settings.darkMode));
    board.setDarkMode(Boolean(player.settings.darkMode));
  }

  function syncPlayHud(snap) {
    hudHearts.forEach((h, idx) => h.classList.toggle('off', idx >= snap.hearts));
    hudLevelPill.textContent = snap.modeType === 'daily' ? 'DAILY' : `Lv ${snap.level}`;
    hudName.textContent = `${snap.name} (${snap.clearedRibbons}/${snap.totalRibbons})`;

    if (snap.difficulty) {
      hudDiff.hidden = false;
      hudDiff.textContent = snap.difficulty;
      hudDiff.dataset.diff = snap.difficulty;
    } else {
      hudDiff.hidden = true;
    }

    hudFill.style.width = `${Math.min(100, snap.progressPct)}%`;
    zoomLabel.textContent = `${snap.zoomPct}%`;
    btnZoomFit.disabled = snap.zoomPct <= 101;
    hudZoomTip.hidden = !(snap.totalRibbons >= 16 && snap.moves === 0 && snap.zoomPct <= 101);

    if (freeHintsLeft > 0) {
      hintBadge.textContent = String(freeHintsLeft);
      btnHint.disabled = false;
    } else {
      hintBadge.textContent = `${GAME_CONFIG.hintCoinCost}c`;
      btnHint.disabled = player.coins < GAME_CONFIG.hintCoinCost;
    }

    hudFps.hidden = !player.settings.showFps;
    if (player.settings.showFps) hudFps.textContent = snap.fps > 0 ? `${snap.fps} FPS` : '-- FPS';
  }

  const board = createBoardAdapter({
    playEl: screens.play,
    stageEl: document.querySelector('#play-stage'),
    boardCanvas: document.querySelector('#board-canvas'),
    overlayCanvas: document.querySelector('#play-overlay'),
    audio,
    onStateChange: syncPlayHud,
    onWinReady(snap) {
      board.setPaused(true);
      let awarded = GAME_CONFIG.dailyWinCoins;
      let firstCompletion = true;
      let isLastLevel = false;

      if (activeEntry.modeType === 'levels') {
        const meta = levels[activeEntry.level - 1];
        const res = completeLevel(player.progress, activeEntry.level, { unlockIds: meta?.unlockIds || [] });
        awarded = res.awarded;
        firstCompletion = res.firstCompletion;
        isLastLevel = activeEntry.level >= levels.length;
        player = grantCoins({ ...player, progress: res.progress }, awarded);
      } else {
        player = grantCoins(player, awarded);
      }
      persist();

      popups.openWinPopup({
        levelLabel: snap.modeType === 'daily' ? 'Daily Challenge' : `Level ${snap.level}`,
        patternName: snap.name,
        moves: snap.moves,
        mistakes: snap.mistakes,
        awarded,
        firstCompletion,
        isLastLevel,
        onNext: () => {
          if (activeEntry.modeType === 'daily') startCampaignLevel(nextUncompleted(player.progress), { bypassLifeCheck: true });
          else startCampaignLevel(activeEntry.level + 1, { bypassLifeCheck: true });
        },
        onHome: () => playCurtainTransition(() => showScreen('home')),
      });
    },
    onFull(snap) {
      board.setPaused(true);
      popups.openLosePopup({
        levelLabel: snap.modeType === 'daily' ? 'Daily Challenge' : `Level ${snap.level}`,
        freeRescueLeft: snap.freeRescueLeft,
        coins: player.coins,
        onRescueFree: () => { if (board.rescue({ free: true })) board.setPaused(false); },
        onRescueCoins: () => {
          const spent = spendCoins(player, RESCUE_COIN_COST);
          if (!spent.ok) return;
          player = spent.player; persist();
          if (board.rescue({ free: false })) board.setPaused(false);
        },
        onRetry: () => {
          const spent = spendLife(player);
          player = spent.player; persist();
          if (!spent.ok) { openLives(() => reloadActiveEntry({ bypassLifeCheck: false })); return; }
          reloadActiveEntry({ bypassLifeCheck: true });
        },
        onHome: () => {
          const spent = spendLife(player); player = spent.player; persist();
          playCurtainTransition(() => showScreen('home'));
        },
      });
    },
  });

  applyTheme();

  function toggleSetting(key) {
    player = { ...player, settings: { ...player.settings, [key]: !player.settings[key] } };
    persist();
    audio.setFlags(player.settings);
    if (key === 'darkMode') applyTheme();
    if (activeScreen === 'play') syncPlayHud(board.getSnapshot());
    return player.settings[key];
  }

  const appFrame = document.querySelector('#app-frame');
  const TAB_LIST = ['home', 'toys', 'shop'];
  const TAB_ORDER = { home: 0, toys: 1, shop: 2 };
  const SLIDE_CLASSES = ['tab-slide-in-right', 'tab-slide-in-left', 'tab-slide-out-left', 'tab-slide-out-right'];
  let slideCleanupTimer = null;
  let swipeStart = null;

  function showFloatingToast(text, tone = '') {
    if (!appFrame) return;
    const t = document.createElement('div');
    t.className = `ui-toast${tone ? ` is-${tone}` : ''}`;
    t.textContent = text;
    appFrame.append(t);
    setTimeout(() => t.remove(), 1200);
  }

  function pulseResourcePill(idx = 1) {
    const pills = screens[activeScreen]?.querySelectorAll('.top-pill');
    const pill = pills?.[idx];
    if (!pill) return;
    pill.classList.remove('is-bump');
    void pill.offsetWidth;
    pill.classList.add('is-bump');
  }

  function clearSlideState() {
    if (slideCleanupTimer) { clearTimeout(slideCleanupTimer); slideCleanupTimer = null; }
    for (const s of Object.values(screens)) {
      s.classList.remove('is-tab-leaving');
      const body = s.querySelector('.home-body, .sub-scroll');
      if (body) body.classList.remove(...SLIDE_CLASSES);
    }
  }

  function showScreen(name, { animate = false } = {}) {
    const prevName = activeScreen;
    const canSlide = animate && prevName !== name && (prevName in TAB_ORDER) && (name in TAB_ORDER) && !screens[prevName].hidden;

    clearSlideState();
    activeScreen = name;

    if (canSlide) {
      const goingRight = TAB_ORDER[name] > TAB_ORDER[prevName];
      const outScreen = screens[prevName];
      const inScreen = screens[name];
      for (const [k, el] of Object.entries(screens)) el.hidden = (k !== name && k !== prevName);
      if (name !== 'play') board.setPaused(true);
      renderMeta();

      outScreen.classList.add('is-tab-leaving');
      const outBody = outScreen.querySelector('.home-body, .sub-scroll');
      const inBody = inScreen.querySelector('.home-body, .sub-scroll');
      if (outBody) outBody.classList.add(goingRight ? 'tab-slide-out-left' : 'tab-slide-out-right');
      if (inBody) inBody.classList.add(goingRight ? 'tab-slide-in-right' : 'tab-slide-in-left');

      slideCleanupTimer = setTimeout(() => {
        if (activeScreen !== name) return;
        outScreen.hidden = true;
        clearSlideState();
      }, 285);
      return;
    }

    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    if (name !== 'play') board.setPaused(true);
    renderMeta();
  }

  function bindMetaSwipe() {
    const frame = document.querySelector('#app-frame');
    if (!frame) return;
    frame.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!(activeScreen in TAB_ORDER) || popups.isOpen()) { swipeStart = null; return; }
      const tgt = e.target;
      if (tgt && typeof tgt.closest === 'function' && tgt.closest('input, select, textarea')) { swipeStart = null; return; }
      swipeStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    frame.addEventListener('pointerup', e => {
      if (!swipeStart || swipeStart.id !== e.pointerId) return;
      const dx = e.clientX - swipeStart.x;
      const dy = e.clientY - swipeStart.y;
      swipeStart = null;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      if (!(activeScreen in TAB_ORDER) || popups.isOpen()) return;
      const targetIdx = TAB_ORDER[activeScreen] + (dx < 0 ? 1 : -1);
      const nextName = Object.keys(TAB_ORDER).find(k => TAB_ORDER[k] === targetIdx);
      if (!nextName || nextName === activeScreen) return;
      audio.playSfx('uiClick');
      showScreen(nextName, { animate: true });
    });
    frame.addEventListener('pointercancel', () => { swipeStart = null; });
  }
  bindMetaSwipe();

  function openLives(afterRefill) {
    player = syncLives(player); persist();
    popups.openLivesPopup({
      display: computeLifeDisplay(player),
      coins: player.coins,
      onRefill: () => {
        const res = buyShopItem(player, 'refill_lives');
        if (res.ok) { player = res.player; persist(); audio.playSfx('coin'); renderMeta(); pulseResourcePill(0); showFloatingToast('Hearts Full!'); afterRefill?.(); }
      },
      onOpenShop: () => showScreen('shop', { animate: true }),
    });
  }

  function openDailyModal() {
    popups.openDailyPopup({
      status: getDailyStatus(player),
      onClaim: () => {
        const r = claimDaily(player);
        if (r.ok) { player = r.player; persist(); audio.playSfx('coin'); renderMeta(); pulseResourcePill(1); showFloatingToast(`+${r.reward || 100} Coins!`, 'gold'); }
      },
      onPlayDaily: () => startDailyPuzzle(),
    });
  }

  function renderMeta() {
    player = syncLives(player);
    const disp = computeLifeDisplay(player);
    const common = {
      onProfile: () => popups.openProfilePopup({
        player,
        stats: { completed: player.progress.completed.length, totalLevels: levels.length, unlocked: player.progress.unlockedItems.length, catalogTotal: GAME_CONFIG.catalog.length },
        onSaveName: name => { player = { ...player, name }; persist(); renderMeta(); },
      }),
      onLives: () => openLives(),
      onDaily: openDailyModal,
      onSettings: () => popups.openSettingsPopup({
        settings: player.settings,
        currentLevel: nextUncompleted(player.progress),
        maxLevel: levels.length,
        onToggle: toggleSetting,
        onToggleFps: () => toggleSetting('showFps'),
        onJumpLevel: lvl => startCampaignLevel(lvl, { bypassLifeCheck: true }),
        onResetProgress: () => { player = { ...player, progress: newProgress(levels.length) }; persist(); renderMeta(); },
      }),
      onSwitchTab: tab => { if (tab === activeScreen) return; audio.playSfx('uiClick'); showScreen(tab, { animate: true }); },
    };

    if (activeScreen === 'home') {
      activeView = renderHome({
        root: screens.home, player, dailyStatus: getDailyStatus(player), lifeDisplay: disp,
        actions: { ...common, onPlayLevel: lvl => startCampaignLevel(lvl) },
      });
    } else if (activeScreen === 'shop') {
      activeView = renderShop({
        root: screens.shop, player, lifeDisplay: disp,
        actions: {
          ...common,
          onBuy: id => {
            const r = buyShopItem(player, id);
            if (r.ok) {
              player = r.player; persist(); audio.playSfx('coin'); renderMeta();
              const isLife = id === 'refill_lives' || id === 'unlimited_15m';
              pulseResourcePill(isLife ? 0 : 1);
              const msg = id === 'free_coins' ? `+${GAME_CONFIG.freeCoinAmount} Coins!` : id === 'refill_lives' ? 'Hearts Full!' : '15m Unlimited!';
              showFloatingToast(msg, id === 'free_coins' ? 'gold' : '');
            }
          },
        },
      });
    } else if (activeScreen === 'toys') {
      activeView = renderToys({
        root: screens.toys, player, levels, subTab: toysSubTab, lifeDisplay: disp,
        actions: {
          ...common,
          onSwitchSubTab: s => { toysSubTab = s; renderMeta(); },
          onPlayLevel: lvl => startCampaignLevel(lvl),
        },
      });
    } else {
      activeView = null;
    }
  }

  async function launchEntry(entry, { bypassLifeCheck = false } = {}) {
    audio.unlock();
    player = syncLives(player);
    const disp = computeLifeDisplay(player);
    if (!bypassLifeCheck && !disp.unlimited && disp.lives <= 0) {
      openLives(() => launchEntry(entry, { bypassLifeCheck: false }));
      return;
    }
    activeEntry = entry;
    freeHintsLeft = GAME_CONFIG.freeHintsPerLevel;
    await playCurtainTransition(() => {
      showScreen('play');
      board.loadLevel(entry);
      board.setPaused(false);
    });
  }

  function startCampaignLevel(num, opts = {}) {
    const clamped = Math.max(1, Math.min(levels.length, Math.trunc(num)));
    const spec = getTangleLevel(dataset, clamped);
    return launchEntry({ level: clamped, label: `Level ${clamped}`, modeType: 'levels', spec }, opts);
  }

  function startDailyPuzzle(opts = {}) {
    const d = getDailyTangleLevel(dataset, calendarDayKey());
    return launchEntry(d, opts);
  }

  function reloadActiveEntry(opts = {}) {
    if (!activeEntry) return startCampaignLevel(1, opts);
    return launchEntry(activeEntry, opts);
  }

  function openPause() {
    if (activeScreen !== 'play' || popups.isOpen()) return;
    const snap = board.getSnapshot();
    if (snap.mode !== 'live') return;
    board.setPaused(true);
    audio.setPaused(true);
    popups.openPausePopup({
      levelLabel: snap.modeType === 'daily' ? 'Daily Challenge' : `Level ${snap.level} · ${snap.name}`,
      settings: player.settings,
      moves: snap.moves,
      unlimited: computeLifeDisplay(player).unlimited,
      onToggle: toggleSetting,
      onResume: () => { audio.setPaused(false); board.setPaused(false); },
      onRestart: () => {
        audio.setPaused(false);
        if (snap.moves > 0) { player = spendLife(player).player; persist(); }
        reloadActiveEntry({ bypassLifeCheck: true });
      },
      onHome: () => {
        audio.setPaused(false);
        if (snap.moves > 0) { player = spendLife(player).player; persist(); }
        playCurtainTransition(() => showScreen('home'));
      },
    });
  }

  document.querySelector('#hud-pause').addEventListener('click', () => { audio.playSfx('uiClick'); openPause(); });
  btnHint.addEventListener('click', () => {
    if (freeHintsLeft > 0) {
      if (board.requestHint() >= 0) { freeHintsLeft--; syncPlayHud(board.getSnapshot()); }
      return;
    }
    const spent = spendCoins(player, GAME_CONFIG.hintCoinCost);
    if (!spent.ok) return;
    if (board.requestHint() >= 0) { player = spent.player; persist(); syncPlayHud(board.getSnapshot()); }
  });
  document.querySelector('#btn-zoom-in').addEventListener('click', () => { audio.playSfx('uiClick'); board.zoomIn(); });
  document.querySelector('#btn-zoom-out').addEventListener('click', () => { audio.playSfx('uiClick'); board.zoomOut(); });
  btnZoomFit.addEventListener('click', () => { audio.playSfx('uiClick'); board.resetCamera(); });

  window.addEventListener('resize', () => board.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && activeScreen === 'play' && !popups.isOpen()) openPause();
  });
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  // Horizontal swipe gesture between meta tabs (Home <-> Gallery <-> Shop)
  appFrame?.addEventListener('pointerdown', e => {
    if (!(activeScreen in TAB_ORDER) || popups.isOpen()) return;
    if (e.target.closest('button, input, dialog')) return;
    swipeStart = { x: e.clientX, y: e.clientY, t: Date.now() };
  });
  appFrame?.addEventListener('pointerup', e => {
    if (!swipeStart) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    const dt = Date.now() - swipeStart.t;
    swipeStart = null;
    if (dt > 550 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const idx = TAB_LIST.indexOf(activeScreen);
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < TAB_LIST.length) {
      audio.playSfx('uiClick');
      showScreen(TAB_LIST[nextIdx], { animate: true });
    }
  });

  setInterval(() => {
    const now = Date.now();
    player = syncLives(player, now);
    const disp = computeLifeDisplay(player, now);
    activeView?.updateLife?.(disp, now);
    popups.updateLiveLifeText(disp);
  }, 1000);

  const direct = Number(new URLSearchParams(location.search).get('level'));
  if (Number.isInteger(direct) && direct >= 1 && direct <= levels.length) {
    activeEntry = { level: direct, label: `Level ${direct}`, modeType: 'levels', spec: getTangleLevel(dataset, direct) };
    showScreen('play');
    board.loadLevel(activeEntry);
    board.setPaused(false);
  } else {
    showScreen('home');
  }

  window.__tangleDebug = {
    getSnapshot: () => board.getSnapshot(),
    jumpLevel: n => startCampaignLevel(n, { bypassLifeCheck: true }),
    requestHint: () => board.requestHint(),
  };

  window.__gameSplash?.finish();
}

boot();
