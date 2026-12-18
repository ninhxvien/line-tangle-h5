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
import { renderHome, renderDaily, renderShop, renderToys, playCurtainTransition } from './flow-ui.mjs';
import { loadTangleDataset, getTangleLevel, getDailyTangleLevel } from './core/level-data.mjs';

function formatMMSS(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function boot() {
  document.title = GAME_CONFIG.title;
  window.__gameSplash?.setProgress(35, 'Loading');
  const dataset = await loadTangleDataset();
  window.__gameSplash?.setProgress(85, 'Loading');

  const levels = buildLevelList(GAME_CONFIG.totalLevels);
  let player = loadPlayer();
  const persist = () => savePlayer(player);

  const audio = createAudio(player.settings);
  const popups = createPopupManager({ audio });
  const appFrame = document.querySelector('#app-frame');
  const screens = {
    home: document.querySelector('#screen-home'),
    daily: document.querySelector('#screen-daily'),
    toys: document.querySelector('#screen-toys'),
    shop: document.querySelector('#screen-shop'),
    play: document.querySelector('#screen-play'),
  };

  let activeScreen = 'home';
  let toysSubTab = 'collection';
  let activeView = null;
  let activeEntry = null;
  let freeHintsLeft = GAME_CONFIG.freeHintsPerLevel;
  let winToastShown = false;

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
  const winToastCard = document.querySelector('#win-toast-card');
  const winToastTitle = document.querySelector('#win-toast-title');
  const winToastSub = document.querySelector('#win-toast-sub');

  // Sunburst Victory Screen elements
  const winScreen = document.querySelector('#win-screen');
  const winStarsArc = document.querySelector('#win-stars-arc');
  const winHeadline = document.querySelector('#win-headline');
  const winStatDiff = document.querySelector('#win-stat-diff');
  const winStatTime = document.querySelector('#win-stat-time');
  const winStatScore = document.querySelector('#win-stat-score');
  const winStatReward = document.querySelector('#win-stat-reward');
  const winMiniAcc = document.querySelector('#win-mini-acc');
  const winMiniCombo = document.querySelector('#win-mini-combo');
  const winMiniHints = document.querySelector('#win-mini-hints');
  const winStepper = document.querySelector('#win-stepper');
  const winNextBtn = document.querySelector('#win-next-btn');
  const winHomeBtn = document.querySelector('#win-home-btn');
  let winNextAction = null;
  let scoreRaf = 0;

  function hideWinOverlays() {
    if (scoreRaf) { cancelAnimationFrame(scoreRaf); scoreRaf = 0; }
    winToastShown = false;
    if (winToastCard) { winToastCard.hidden = true; winToastCard.classList.remove('is-in'); }
    if (winScreen) { winScreen.hidden = true; winScreen.classList.remove('is-in'); }
  }

  function openSunburstVictory({ snap, awarded, isLastLevel, onNext }) {
    hideWinOverlays();
    const starCount = snap.mistakes === 0 ? 3 : snap.mistakes === 1 ? 2 : 1;
    const headline = snap.mistakes === 0 && snap.elapsedSec <= 40 ? 'Super Speed!' : snap.mistakes === 0 ? 'Flawless!' : 'Well Done!';
    winHeadline.textContent = headline;
    winStatDiff.textContent = snap.difficulty === 'NIGHTMARE' ? 'Nightmare' : snap.difficulty === 'EXTRA HARD' ? 'Hard' : 'Normal';
    winStatTime.textContent = formatMMSS(snap.elapsedSec);
    winStatReward.textContent = `+${awarded} Coins`;
    winMiniAcc.textContent = `${snap.accuracyPct}%`;
    winMiniCombo.textContent = String(snap.maxCombo || 0);
    winMiniHints.textContent = String(snap.hintsUsed || 0);

    // 3 arcing glossy 3D stars matching v1_28s.png
    winStarsArc.replaceChildren();
    for (let i = 0; i < 3; i++) {
      const s = document.createElement('span');
      s.className = `win-star-item${i === 1 ? ' is-center' : ''}${i < starCount ? ' is-lit' : ''}`;
      s.style.animationDelay = `${120 + i * 130}ms`;
      s.innerHTML = `<svg viewBox="0 0 48 48" width="${i === 1 ? 66 : 54}" height="${i === 1 ? 66 : 54}" aria-hidden="true">
        <defs>
          <linearGradient id="sg${i}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#FFF59D"/>
            <stop offset="48%" stop-color="#FFD43B"/>
            <stop offset="100%" stop-color="#F59E0B"/>
          </linearGradient>
        </defs>
        <path d="M24 3.5l6.2 12.6 13.9 2-10 9.8 2.4 13.8L24 35.2 11.5 41.7l2.4-13.8-10-9.8 13.9-2L24 3.5z"
          fill="${i < starCount ? `url(#sg${i})` : '#E4D4BA'}"
          stroke="${i < starCount ? '#E58A08' : '#C9B596'}" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`;
      winStarsArc.append(s);
    }

    // Horizontal 5-level stepper matching v1_28s.png
    winStepper.replaceChildren();
    const cur = snap.modeType === 'daily' ? nextUncompleted(player.progress) : snap.level;
    const startL = Math.max(1, Math.min(levels.length - 4, cur - 1));
    for (let lv = startL; lv < startL + 5; lv++) {
      const dot = document.createElement('span');
      const isCur = lv === cur;
      const isMilestone = lv % 5 === 0 && !isCur;
      dot.className = `ws-node${isCur ? ' is-current' : isMilestone ? ' is-milestone' : ''}`;
      dot.textContent = String(lv);
      winStepper.append(dot);
    }

    winNextBtn.textContent = isLastLevel ? 'Home' : 'Next';
    winNextAction = isLastLevel ? () => playCurtainTransition(() => { hideWinOverlays(); showScreen('home'); }) : onNext;

    winScreen.hidden = false;
    requestAnimationFrame(() => winScreen.classList.add('is-in'));

    // Smooth rolling score counter (0 -> snap.score over 680ms)
    const targetScore = snap.score || 500;
    const t0 = performance.now();
    const tickScore = now => {
      const u = Math.min(1, (now - t0) / 680);
      const eased = 1 - Math.pow(1 - u, 3);
      winStatScore.textContent = String(Math.round(targetScore * eased));
      if (u < 1) scoreRaf = requestAnimationFrame(tickScore);
    };
    scoreRaf = requestAnimationFrame(tickScore);
  }

  winNextBtn.addEventListener('click', () => {
    audio.playSfx('uiClick');
    const fn = winNextAction;
    winNextAction = null;
    hideWinOverlays();
    fn?.();
  });
  winHomeBtn.addEventListener('click', () => {
    audio.playSfx('uiClick');
    winNextAction = null;
    playCurtainTransition(() => { hideWinOverlays(); showScreen('home'); });
  });

  function applyTheme() {
    document.body.classList.toggle('theme-dark', Boolean(player.settings.darkMode));
    board.setDarkMode(Boolean(player.settings.darkMode));
  }

  function syncPlayHud(snap) {
    hudHearts.forEach((h, idx) => h.classList.toggle('off', idx >= snap.hearts));
    hudLevelPill.textContent = snap.modeType === 'daily' ? 'Daily Challenge' : `Level ${snap.level}`;
    hudName.textContent = `${snap.name} (${snap.clearedRibbons}/${snap.totalRibbons})`;

    if (snap.difficulty) {
      hudDiff.hidden = false;
      hudDiff.textContent = snap.difficulty === 'NIGHTMARE' ? 'Nightmare' : 'Hard';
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

    // Slide in "One-Shot Win!" banner during win celebration matching v1_25s.png & v2_48s.png
    if (snap.mode === 'won' && !winToastShown && winToastCard) {
      winToastShown = true;
      winToastTitle.textContent = snap.mistakes === 0 ? 'One-Shot Win!' : 'Well Done!';
      const pct = snap.mistakes === 0 ? (83 + ((snap.level * 7) % 15) + 0.3).toFixed(1) : (64 + ((snap.level * 5) % 18) + 0.2).toFixed(1);
      winToastSub.innerHTML = `You're in the top <b>${pct}%</b> who beat this!`;
      winToastCard.hidden = false;
      requestAnimationFrame(() => winToastCard.classList.add('is-in'));
    }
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
      let isLastLevel = false;

      if (activeEntry.modeType === 'levels') {
        const meta = levels[activeEntry.level - 1];
        const res = completeLevel(player.progress, activeEntry.level, { unlockIds: meta?.unlockIds || [] });
        awarded = res.awarded;
        isLastLevel = activeEntry.level >= levels.length;
        player = grantCoins({ ...player, progress: res.progress }, awarded);
      } else {
        player = grantCoins(player, awarded);
      }
      persist();

      openSunburstVictory({
        snap,
        awarded,
        isLastLevel,
        onNext: () => {
          if (activeEntry.modeType === 'daily') startCampaignLevel(nextUncompleted(player.progress), { bypassLifeCheck: true });
          else startCampaignLevel(activeEntry.level + 1, { bypassLifeCheck: true });
        },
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

  const TAB_LIST = ['home', 'daily', 'toys', 'shop'];
  const TAB_ORDER = { home: 0, daily: 1, toys: 2, shop: 3 };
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
    if (name !== 'play') hideWinOverlays();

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
        outScreen.hidden = true;
        clearSlideState();
      }, 290);
      return;
    }

    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    if (name !== 'play') board.setPaused(true);
    renderMeta();
  }

  function openLives(afterRefill) {
    player = syncLives(player); persist();
    popups.openLivesPopup({
      display: computeLifeDisplay(player),
      coins: player.coins,
      onRefill: () => {
        const res = buyShopItem(player, 'refill_lives');
        if (res.ok) { player = res.player; persist(); audio.playSfx('coin'); renderMeta(); showFloatingToast('Hearts Full!'); afterRefill?.(); }
      },
      onOpenShop: () => showScreen('shop', { animate: true }),
    });
  }

  function renderMeta() {
    player = syncLives(player);
    const disp = computeLifeDisplay(player);
    const dailyStatus = getDailyStatus(player);
    const common = {
      onProfile: () => popups.openProfilePopup({
        player,
        stats: { completed: player.progress.completed.length, totalLevels: levels.length, unlocked: player.progress.unlockedItems.length, catalogTotal: GAME_CONFIG.catalog.length },
        onSaveName: name => { player = { ...player, name }; persist(); renderMeta(); },
      }),
      onLives: () => openLives(),
      onSwitchTab: tab => { if (tab === activeScreen) return; audio.playSfx('uiClick'); showScreen(tab, { animate: true }); },
    };

    if (activeScreen === 'home') {
      activeView = renderHome({
        root: screens.home, player, dailyStatus, lifeDisplay: disp,
        actions: {
          ...common,
          onOpenLevels: () => { toysSubTab = 'levels'; showScreen('toys', { animate: true }); },
          onPlayLevel: lvl => startCampaignLevel(lvl),
        },
      });
    } else if (activeScreen === 'daily') {
      activeView = renderDaily({
        root: screens.daily, player, dailyStatus,
        actions: {
          ...common,
          onPlayDaily: () => startDailyPuzzle(),
          onClaimDaily: () => {
            const r = claimDaily(player);
            if (r.ok) { player = r.player; persist(); audio.playSfx('coin'); renderMeta(); showFloatingToast(`+${r.reward || 100} Coins!`, 'gold'); }
          },
        },
      });
    } else if (activeScreen === 'toys') {
      activeView = renderToys({
        root: screens.toys, player, levels, subTab: toysSubTab, dailyStatus,
        actions: {
          ...common,
          onSwitchSubTab: s => { toysSubTab = s; renderMeta(); },
          onPlayLevel: lvl => startCampaignLevel(lvl),
        },
      });
    } else if (activeScreen === 'shop') {
      activeView = renderShop({
        root: screens.shop, player, lifeDisplay: disp, dailyStatus,
        actions: {
          ...common,
          onToggleSetting: key => { audio.playSfx('uiClick'); return toggleSetting(key); },
          onPlayLevel: lvl => startCampaignLevel(lvl, { bypassLifeCheck: true }),
          onBuy: id => {
            const r = buyShopItem(player, id);
            if (r.ok) {
              player = r.player; persist(); audio.playSfx('coin'); renderMeta();
              const msg = id === 'free_coins' ? `+${GAME_CONFIG.freeCoinAmount} Coins!` : id === 'refill_lives' ? 'Hearts Full!' : '15m Unlimited!';
              showFloatingToast(msg, id === 'free_coins' ? 'gold' : '');
            }
          },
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
    hideWinOverlays();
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
    if (activeScreen !== 'play' || popups.isOpen() || !winScreen.hidden) return;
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

  // Horizontal swipe gesture across all 4 meta tabs (Home <-> Daily <-> Collection <-> Settings)
  appFrame?.addEventListener('pointerdown', e => {
    if (!(activeScreen in TAB_ORDER) || popups.isOpen()) return;
    if (e.target.closest('button, input, select, dialog')) return;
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
    openWinPreview: () => openSunburstVictory({
      snap: { level: 16, modeType: 'levels', difficulty: 'EXTRA HARD', elapsedSec: 36, score: 1380, mistakes: 0, accuracyPct: 100, maxCombo: 4, hintsUsed: 0 },
      awarded: 50, isLastLevel: false, onNext: () => startCampaignLevel(17, { bypassLifeCheck: true }),
    }),
  };

  window.__gameSplash?.finish();
}

boot();
