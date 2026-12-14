import { createInitialState, startGame, stepSimulation } from './game/simulation';
import { KitchenSceneManager } from './render/sceneManager';
import { InputController } from './ui/controls';
import { GameHUD } from './ui/hud';
import type { PlayerInput } from './types/game';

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

  const state = createInitialState(150);
  const scene = new KitchenSceneManager(canvas, state);
  const input = new InputController(controlsRoot);
  input.setVisible(false);

  const hud = new GameHUD(hudRoot, overlayRoot, {
    onStart: () => {
      startGame(state);
      input.setVisible(true);
    },
    onRestart: () => {
      startGame(state);
      input.setVisible(true);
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
      input.pollInput(); // Flush any pending edge press while in menu/ended
    }

    if (state.phase !== lastPhase) {
      input.setVisible(state.phase === 'playing');
      lastPhase = state.phase;
    }

    const localPlayer = state.players[LOCAL_PLAYER_ID];
    if (localPlayer) {
      input.setActionContext(localPlayer.actionContext);
    }

    scene.sync(state, dt);
    hud.update(state, project, currentFps);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
