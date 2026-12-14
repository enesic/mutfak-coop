import { LEVELS } from './game/levels';
import {
  createInitialState,
  drainSfxQueue,
  startGame,
  stepSimulation
} from './game/simulation';
import {
  UPGRADES,
  buyUpgrade,
  loadProgress,
  recordShiftResult,
  saveProgress
} from './game/upgrades';
import { KitchenSceneManager } from './render/sceneManager';
import { InputController } from './ui/controls';
import { GameHUD } from './ui/hud';
import { SoundEngine } from './ui/sound';
import type { PlayerInput, UpgradeId } from './types/game';

const LOCAL_PLAYER_ID = 'p1';
const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const controlsRoot = document.getElementById('controls-root');
  const overlayRoot = document.getElementById('overlay-root');

  if (!canvas || !hudRoot || !controlsRoot || !overlayRoot) {
    throw new Error('Gerekli DOM elemanları (#game-canvas, #hud-root, #controls-root, #overlay-root) bulunamadı.');
  }

  let progress = loadProgress();
  const state = createInitialState(1, progress.upgrades);
  const scene = new KitchenSceneManager(canvas, state);
  const input = new InputController(controlsRoot);
  const sound = new SoundEngine(progress.soundEnabled);
  input.setVisible(false);

  const unlockAudioOnce = (): void => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  const startSelectedLevel = (levelId: number): void => {
    sound.unlock();
    startGame(state, levelId, progress.upgrades);
    input.setVisible(true);
  };

  const hud = new GameHUD(hudRoot, overlayRoot, {
    onStartLevel: (levelId: number) => {
      startSelectedLevel(levelId);
    },
    onRestart: () => {
      startSelectedLevel(state.levelId);
    },
    onBuyUpgrade: (id: UpgradeId) => {
      sound.unlock();
      if (buyUpgrade(progress, id)) {
        saveProgress(progress);
        state.upgrades = { ...progress.upgrades };
        sound.play('serve_ok');
      } else {
        sound.play('serve_wrong');
      }
    },
    onToggleSound: () => {
      sound.unlock();
      progress = {
        ...progress,
        soundEnabled: !progress.soundEnabled
      };
      sound.setEnabled(progress.soundEnabled);
      saveProgress(progress);
      if (progress.soundEnabled) {
        sound.play('pickup');
      }
    },
    onBackToMenu: () => {
      state.phase = 'menu';
      input.setVisible(false);
    }
  });

  const handleResize = (): void => {
    scene.resize();
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  const project = (x: number, y: number, z: number) => scene.projectToScreen(x, y, z);

  let lastTime = performance.now();
  let accumulator = 0;
  let fpsFrames = 0;
  let fpsTimer = 0;
  let currentFps = 60;
  let lastPhase = state.phase;

  const frame = (now: number): void => {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);

    fpsFrames += 1;
    fpsTimer += rawDt;
    if (fpsTimer >= 0.5) {
      currentFps = Math.round(fpsFrames / fpsTimer);
      fpsFrames = 0;
      fpsTimer = 0;
    }

    if (state.phase === 'playing') {
      const polled: PlayerInput = input.pollInput();
      accumulator += dt;
      let firstSubstep = true;
      while (accumulator >= FIXED_DT) {
        stepSimulation(state, FIXED_DT, {
          [LOCAL_PLAYER_ID]: firstSubstep
            ? polled
            : {
                moveX: polled.moveX,
                moveZ: polled.moveZ,
                actionPressed: false,
                actionHeld: polled.actionHeld
              }
        });
        firstSubstep = false;
        accumulator -= FIXED_DT;
      }
      if (firstSubstep && polled.actionPressed) {
        stepSimulation(state, dt, { [LOCAL_PLAYER_ID]: polled });
      }
    } else {
      accumulator = 0;
      input.pollInput();
    }

    const sfxList = drainSfxQueue(state);
    for (const sfx of sfxList) {
      sound.play(sfx);
    }

    if (state.phase !== lastPhase) {
      if (lastPhase === 'playing' && state.phase === 'ended') {
        const earnedCoins = state.score + state.tips;
        progress = recordShiftResult(progress, state.levelId, earnedCoins, state.earnedStars);
        saveProgress(progress);
      }
      input.setVisible(state.phase === 'playing');
      lastPhase = state.phase;
    }

    const localPlayer = state.players[LOCAL_PLAYER_ID];
    if (localPlayer) {
      input.setActionContext(localPlayer.actionContext);
    }

    scene.sync(state, dt);
    hud.update(state, progress, LEVELS, UPGRADES, project, currentFps);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
