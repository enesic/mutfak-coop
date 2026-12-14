import { LEVELS } from './game/levels';
import {
  addPlayer,
  createInitialState,
  drainSfxQueue,
  removePlayer,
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
import { RoomManager } from './net/roomManager';
import { KitchenSceneManager } from './render/sceneManager';
import { InputController } from './ui/controls';
import { GameHUD } from './ui/hud';
import { SoundEngine } from './ui/sound';
import type { GameState, PlayerInput, UpgradeId } from './types/game';

const HOST_PLAYER_ID = 'p1';
const GUEST_PLAYER_ID = 'p2';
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
  let state: GameState = createInitialState(1, progress.upgrades);
  const scene = new KitchenSceneManager(canvas, state);
  const input = new InputController(controlsRoot);
  const sound = new SoundEngine(progress.soundEnabled);
  const room = new RoomManager();
  input.setVisible(false);

  const unlockAudioOnce = (): void => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  // Guest receives authoritative snapshots from Host
  room.onRemoteState((remoteState: GameState) => {
    const lobby = room.getState();
    if (lobby.role !== 'guest') return;
    const prevPhase = state.phase;
    state = remoteState;
    const remoteSfx = drainSfxQueue(state);
    for (const sfx of remoteSfx) {
      sound.play(sfx);
    }
    if (prevPhase === 'playing' && state.phase === 'ended') {
      const earnedCoins = state.score + state.tips;
      progress = recordShiftResult(progress, state.levelId, earnedCoins, state.earnedStars);
      saveProgress(progress);
    }
    input.setVisible(state.phase === 'playing');
  });

  const startSoloLevel = (levelId: number): void => {
    sound.unlock();
    removePlayer(state, GUEST_PLAYER_ID);
    startGame(state, levelId, progress.upgrades);
    input.setVisible(true);
  };

  const startCoopMatch = (levelId: number): void => {
    sound.unlock();
    const lobby = room.getState();
    if (lobby.role !== 'host') return;
    addPlayer(state, GUEST_PLAYER_ID, lobby.guestName ?? 'Şef 2', 1);
    startGame(state, levelId, progress.upgrades);
    room.startMatch(state);
    input.setVisible(true);
  };

  const hud = new GameHUD(hudRoot, overlayRoot, {
    onStartLevel: (levelId: number) => {
      startSoloLevel(levelId);
    },
    onRestart: () => {
      const lobby = room.getState();
      if (lobby.role === 'host') {
        startCoopMatch(state.levelId);
      } else if (lobby.role === 'solo') {
        startSoloLevel(state.levelId);
      }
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
      const lobby = room.getState();
      if (lobby.role !== 'solo') {
        void room.leaveRoom();
      }
      removePlayer(state, GUEST_PLAYER_ID);
      state.phase = 'menu';
      input.setVisible(false);
    },
    onCreateRoom: (levelId: number) => {
      sound.unlock();
      void room.createRoom(levelId, 'Şef 1');
    },
    onJoinRoom: (code: string) => {
      sound.unlock();
      void room.joinRoom(code, 'Şef 2');
    },
    onLeaveRoom: () => {
      void room.leaveRoom();
      removePlayer(state, GUEST_PLAYER_ID);
      state.phase = 'menu';
      input.setVisible(false);
    },
    onStartCoopMatch: () => {
      const lobby = room.getState();
      startCoopMatch(lobby.selectedLevelId);
    },
    onSelectCoopLevel: (levelId: number) => {
      room.setSelectedLevel(levelId);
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

    const lobby = room.getState();

    if (lobby.role === 'guest') {
      // Guest only streams local input to Host and renders synced state
      accumulator = 0;
      const polled: PlayerInput = input.pollInput();
      if (state.phase === 'playing') {
        room.sendGuestInput(polled);
      }
    } else {
      // Solo or Host runs authoritative simulation
      if (state.phase === 'playing') {
        const polled: PlayerInput = input.pollInput();
        const guestPolled: PlayerInput | null =
          lobby.role === 'host' ? room.consumeGuestInput() : null;

        accumulator += dt;
        let firstSubstep = true;
        while (accumulator >= FIXED_DT) {
          const stepInputs: Record<string, PlayerInput> = {
            [HOST_PLAYER_ID]: firstSubstep
              ? polled
              : {
                  moveX: polled.moveX,
                  moveZ: polled.moveZ,
                  actionPressed: false,
                  actionHeld: polled.actionHeld
                }
          };
          if (guestPolled) {
            stepInputs[GUEST_PLAYER_ID] = firstSubstep
              ? guestPolled
              : {
                  moveX: guestPolled.moveX,
                  moveZ: guestPolled.moveZ,
                  actionPressed: false,
                  actionHeld: guestPolled.actionHeld
                };
          }
          stepSimulation(state, FIXED_DT, stepInputs);
          firstSubstep = false;
          accumulator -= FIXED_DT;
        }
        if (firstSubstep && (polled.actionPressed || guestPolled?.actionPressed)) {
          const stepInputs: Record<string, PlayerInput> = { [HOST_PLAYER_ID]: polled };
          if (guestPolled) {
            stepInputs[GUEST_PLAYER_ID] = guestPolled;
          }
          stepSimulation(state, dt, stepInputs);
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

      if (lobby.role === 'host' && (state.phase === 'playing' || state.phase === 'ended')) {
        room.publishState(state, sfxList);
      }
    }

    const localId = lobby.role === 'guest' ? GUEST_PLAYER_ID : HOST_PLAYER_ID;
    const localPlayer = state.players[localId];
    if (localPlayer) {
      input.setActionContext(localPlayer.actionContext);
    } else {
      input.setActionContext('NONE');
    }

    scene.sync(state, dt);
    hud.update(state, progress, LEVELS, UPGRADES, lobby, project, currentFps);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
