import {
  LEVELS,
  getApplianceIdFromChar,
  getLevel,
  placeApplianceOnLayout,
  removeApplianceFromLayout,
  rotateConveyorOnLayout,
  swapLayoutTiles,
  validateCustomLayout
} from './game/levels';
import {
  DASH_COOLDOWN,
  addPlayer,
  applyCustomizationPreview,
  createInitialState,
  drainSfxQueue,
  getStation,
  removePlayer,
  startGame,
  stepSimulation
} from './game/simulation';
import {
  applyRunCard,
  beginRunDay,
  buyBlueprint,
  buyCabinetBlueprint,
  placeRunBlueprintAt,
  rerollRunBlueprints,
  startRogueliteRun,
  storeBlueprintInCabinet,
  swapRunStations
} from './game/roguelite';
import {
  APPLIANCES,
  UPGRADES,
  buyAppliance,
  buyUpgrade,
  loadProgress,
  recordShiftResult,
  saveProgress
} from './game/upgrades';
import { RoomManager } from './net/roomManager';
import { initMobileBridge, triggerHaptic } from './native/mobileBridge';
import { KitchenSceneManager } from './render/sceneManager';
import { InputController } from './ui/controls';
import { GameHUD } from './ui/hud';
import { SoundEngine } from './ui/sound';
import type {
  ApplianceId,
  GameState,
  PlayerInput,
  RestaurantCustomization,
  RunCardId,
  RunMainDish,
  StationState,
  UpgradeId
} from './types/game';

const HOST_PLAYER_ID = 'p1';
const GUEST_PLAYER_ID = 'p2';
const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;

function getStationTurkishLabel(station: StationState | null | undefined): string {
  if (!station) return 'Karo';
  switch (station.type) {
    case 'floor':
      return 'Mutfak Zemini';
    case 'dining_floor':
      return 'Salon Parkesi';
    case 'counter':
      return 'Tezgâh';
    case 'cutting_board':
      return 'Kesme Tahtası';
    case 'stove':
      return 'Ocak';
    case 'safety_hob':
      return 'Güvenli Ocak';
    case 'mixer':
      return 'Otomatik Mikser';
    case 'dishwasher':
      return 'Bulaşık Makinesi';
    case 'conveyor':
      return 'Taşıyıcı Bant';
    case 'sink':
      return 'Lavabo';
    case 'plate_rack':
      return 'Temiz Tabaklar';
    case 'plate_return':
      return 'Kirli Tabak Dönüşü';
    case 'serving_window':
      return 'Servis Penceresi';
    case 'trash':
      return 'Çöp Kutusu';
    case 'table':
      return 'Yemek Masası';
    case 'door':
      return 'Giriş Kapısı';
    case 'plant':
      return 'Salon Bitkisi';
    case 'booking_desk':
      return 'Çağrı Masası';
    case 'crate': {
      switch (station.crateIngredient) {
        case 'lettuce':
          return 'Marul Kasası';
        case 'tomato':
          return 'Domates Kasası';
        case 'meat':
          return 'Et Kasası';
        case 'bun':
          return 'Ekmek Kasası';
        case 'cheese':
          return 'Peynir Kasası';
        case 'dough':
          return 'Hamur Kasası';
        case 'steak':
        case 'steak_rare':
        case 'steak_medium':
        case 'steak_well':
          return 'Biftek Kasası';
        case 'pie':
          return 'Turta Kasası';
        default:
          return 'Malzeme Kasası';
      }
    }
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  const controlsRoot = document.getElementById('controls-root');
  const overlayRoot = document.getElementById('overlay-root');

  if (!canvas || !hudRoot || !controlsRoot || !overlayRoot) {
    throw new Error('Gerekli DOM elemanları (#game-canvas, #hud-root, #controls-root, #overlay-root) bulunamadı.');
  }

  let progress = loadProgress();
  let state: GameState = createInitialState(1, progress.upgrades, progress.customization);
  const scene = new KitchenSceneManager(canvas, state);
  const input = new InputController(controlsRoot);
  const sound = new SoundEngine(progress.soundEnabled);
  const room = new RoomManager();
  input.setVisible(false);
  void initMobileBridge();

  let designLevelId = 1;
  let selectedDesignTile: { gx: number; gz: number } | null = null;
  let placementAppliance: ApplianceId | null = null;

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
      triggerHaptic(sfx);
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
    state.run = undefined;
    removePlayer(state, GUEST_PLAYER_ID);
    startGame(state, levelId, progress.upgrades, progress.customization);
    input.setVisible(true);
  };

  const startCoopMatch = (levelId: number): void => {
    sound.unlock();
    const lobby = room.getState();
    if (lobby.role !== 'host') return;
    state.run = undefined;
    addPlayer(state, GUEST_PLAYER_ID, lobby.guestName ?? 'Şef 2', 1);
    startGame(state, levelId, progress.upgrades, progress.customization);
    room.startMatch(state);
    input.setVisible(true);
  };

  const startRunMode = (mainDish: RunMainDish, maxHearts: 1 | 3): void => {
    sound.unlock();
    const lobby = room.getState();
    if (lobby.role === 'host') {
      addPlayer(state, GUEST_PLAYER_ID, lobby.guestName ?? 'Şef 2', 1);
    } else {
      removePlayer(state, GUEST_PLAYER_ID);
    }
    startRogueliteRun(state, mainDish, maxHearts, progress.upgrades, progress.customization);
    selectedDesignTile = null;
    scene.setDesignSelection(null);
    input.setVisible(false);
    if (lobby.role === 'host') {
      room.startMatch(state);
    }
  };

  const clearDesignSelection = (errorMessage: string | null = null, keepPlacement = false): void => {
    selectedDesignTile = null;
    if (!keepPlacement) placementAppliance = null;
    scene.setDesignSelection(null);
    hud.setDesignFeedback(null, errorMessage, {
      canRotate: false,
      canRemove: false,
      placementAppliance
    });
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
    onBuyAppliance: (id: ApplianceId) => {
      sound.unlock();
      if (buyAppliance(progress, id)) {
        saveProgress(progress);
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
      state.run = undefined;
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
      if (lobby.gameMode === 'roguelite') {
        startRunMode(lobby.runMainDish, lobby.runMaxHearts);
      } else {
        startCoopMatch(lobby.selectedLevelId);
      }
    },
    onSelectCoopLevel: (levelId: number) => {
      room.setSelectedLevel(levelId);
    },
    onSetCoopConfig: (patch) => {
      room.setCoopGameConfig(patch);
    },
    onUpdateCustomization: (patch: Partial<RestaurantCustomization>) => {
      sound.unlock();
      progress = {
        ...progress,
        customization: {
          ...progress.customization,
          ...patch,
          chefs: patch.chefs
            ? [{ ...patch.chefs[0] }, { ...patch.chefs[1] }]
            : progress.customization.chefs,
          customLayouts: patch.customLayouts ?? progress.customization.customLayouts
        }
      };
      saveProgress(progress);
      applyCustomizationPreview(state, designLevelId, progress.customization);
      sound.play('pickup');
    },
    onDesignLevelChange: (levelId: number) => {
      designLevelId = levelId;
      clearDesignSelection(null);
      applyCustomizationPreview(state, designLevelId, progress.customization);
      sound.play('pickup');
    },
    onResetLevelLayout: (levelId: number) => {
      sound.unlock();
      const nextLayouts = { ...progress.customization.customLayouts };
      delete nextLayouts[levelId];
      progress = {
        ...progress,
        customization: {
          ...progress.customization,
          customLayouts: nextLayouts
        }
      };
      saveProgress(progress);
      clearDesignSelection(null);
      applyCustomizationPreview(state, levelId, progress.customization);
      sound.play('wash_done');
    },
    onDesignModeChange: (active: boolean, _tab: 'layout' | 'decor' | 'chefs', levelId: number) => {
      designLevelId = levelId;
      clearDesignSelection(null);
      if (active) {
        addPlayer(state, GUEST_PLAYER_ID, 'Şef 2', 1);
        applyCustomizationPreview(state, designLevelId, progress.customization);
      } else {
        if (room.getState().role === 'solo') {
          removePlayer(state, GUEST_PLAYER_ID);
        }
        applyCustomizationPreview(state, state.levelId, progress.customization);
      }
    },
    onSelectPlacementAppliance: (id: ApplianceId | null) => {
      sound.unlock();
      placementAppliance = id;
      selectedDesignTile = null;
      scene.setDesignSelection(null);
      hud.setDesignFeedback(null, null, {
        canRotate: false,
        canRemove: false,
        placementAppliance: id
      });
      sound.play('pickup');
    },
    onRotateSelectedConveyor: () => {
      if (!selectedDesignTile) return;
      sound.unlock();
      const level = getLevel(designLevelId);
      const currentLayout = progress.customization.customLayouts[designLevelId] ?? level.layout;
      const rotated = rotateConveyorOnLayout(
        currentLayout,
        selectedDesignTile.gx,
        selectedDesignTile.gz
      );
      if (!rotated) {
        sound.play('serve_wrong');
        return;
      }
      progress = {
        ...progress,
        customization: {
          ...progress.customization,
          customLayouts: {
            ...progress.customization.customLayouts,
            [designLevelId]: rotated
          }
        }
      };
      saveProgress(progress);
      applyCustomizationPreview(state, designLevelId, progress.customization);
      sound.play('pickup');
    },
    onRemoveSelectedAppliance: () => {
      if (!selectedDesignTile) return;
      sound.unlock();
      const level = getLevel(designLevelId);
      const currentLayout = progress.customization.customLayouts[designLevelId] ?? level.layout;
      const result = removeApplianceFromLayout(
        currentLayout,
        selectedDesignTile.gx,
        selectedDesignTile.gz
      );
      if (!result) {
        sound.play('serve_wrong');
        return;
      }
      const check = validateCustomLayout(result.layout, level);
      if (!check.valid) {
        sound.play('serve_wrong');
        clearDesignSelection(check.reason ?? 'Bu alet kaldırılamaz!');
        return;
      }
      progress = {
        ...progress,
        ownedAppliances: {
          ...progress.ownedAppliances,
          [result.removed]: (progress.ownedAppliances[result.removed] ?? 0) + 1
        },
        customization: {
          ...progress.customization,
          customLayouts: {
            ...progress.customization.customLayouts,
            [designLevelId]: result.layout
          }
        }
      };
      saveProgress(progress);
      applyCustomizationPreview(state, designLevelId, progress.customization);
      clearDesignSelection(null);
      sound.play('drop');
    },
    onStartRun: (mainDish: RunMainDish, maxHearts: 1 | 3) => {
      startRunMode(mainDish, maxHearts);
    },
    onBeginRunDay: () => {
      sound.unlock();
      selectedDesignTile = null;
      scene.setDesignSelection(null);
      beginRunDay(state);
      input.setVisible(true);
      if (room.getState().role === 'host') {
        room.publishState(state, []);
      }
      sound.play('serve_ok');
    },
    onBuyBlueprint: (offerId: string) => {
      sound.unlock();
      if (buyBlueprint(state, offerId)) {
        sound.play('serve_ok');
        if (room.getState().role === 'host') room.publishState(state, []);
      } else {
        sound.play('serve_wrong');
      }
    },
    onRerollBlueprints: () => {
      sound.unlock();
      if (rerollRunBlueprints(state)) {
        sound.play('pickup');
        if (room.getState().role === 'host') room.publishState(state, []);
      } else {
        sound.play('serve_wrong');
      }
    },
    onStoreBlueprintInCabinet: (offerId: string) => {
      sound.unlock();
      if (storeBlueprintInCabinet(state, offerId)) {
        sound.play('pickup');
        if (room.getState().role === 'host') room.publishState(state, []);
      } else {
        sound.play('serve_wrong');
      }
    },
    onBuyCabinetBlueprint: () => {
      sound.unlock();
      if (buyCabinetBlueprint(state)) {
        sound.play('serve_ok');
        if (room.getState().role === 'host') room.publishState(state, []);
      } else {
        sound.play('serve_wrong');
      }
    },
    onSelectRunCard: (cardId: RunCardId) => {
      sound.unlock();
      if (applyRunCard(state, cardId)) {
        sound.play('serve_ok');
        if (room.getState().role === 'host') room.publishState(state, []);
      } else {
        sound.play('serve_wrong');
      }
    }
  });

  // 3D Canvas Tap-to-Swap & Blueprint Placement in Restaurant Layout Designer & Prep Phase
  canvas.addEventListener('pointerdown', (ev: PointerEvent) => {
    // Live Roguelite Prep Phase: place bought blueprints or rearrange kitchen live
    if (hud.isPrepPhaseInteractive() && state.run?.active) {
      sound.unlock();
      const hit = scene.pickTileAt(ev.clientX, ev.clientY);
      if (!hit) {
        selectedDesignTile = null;
        scene.setDesignSelection(null);
        return;
      }
      if (state.run.pendingPlacement) {
        const res = placeRunBlueprintAt(state, hit.gx, hit.gz);
        if (res.ok) {
          sound.play('serve_ok');
          if (room.getState().role === 'host') room.publishState(state, []);
        } else {
          sound.play('serve_wrong');
        }
        return;
      }
      if (!selectedDesignTile) {
        selectedDesignTile = hit;
        scene.setDesignSelection(hit);
        sound.play('pickup');
        return;
      }
      if (selectedDesignTile.gx === hit.gx && selectedDesignTile.gz === hit.gz) {
        selectedDesignTile = null;
        scene.setDesignSelection(null);
        sound.play('drop');
        return;
      }
      const swapped = swapRunStations(
        state,
        selectedDesignTile.gx,
        selectedDesignTile.gz,
        hit.gx,
        hit.gz
      );
      selectedDesignTile = null;
      scene.setDesignSelection(null);
      sound.play(swapped.ok ? 'serve_ok' : 'serve_wrong');
      if (swapped.ok && room.getState().role === 'host') {
        room.publishState(state, []);
      }
      return;
    }

    if (!hud.isLayoutDesignerOpen()) return;
    sound.unlock();

    const hit = scene.pickTileAt(ev.clientX, ev.clientY);
    if (!hit) {
      clearDesignSelection(null);
      return;
    }

    const level = getLevel(designLevelId);
    const currentLayout = progress.customization.customLayouts[designLevelId] ?? level.layout;
    const hitChar = currentLayout[hit.gz]?.[hit.gx] ?? '';

    // Blueprint placement mode
    if (placementAppliance) {
      const owned = progress.ownedAppliances[placementAppliance] ?? 0;
      if (owned <= 0) {
        sound.play('serve_wrong');
        clearDesignSelection('Envanterde bu aletten kalmadı!', false);
        return;
      }
      const placed = placeApplianceOnLayout(currentLayout, hit.gx, hit.gz, placementAppliance);
      if (!placed) {
        sound.play('serve_wrong');
        clearDesignSelection('Sadece boş tezgâhlara yerleştirebilirsin!', true);
        return;
      }
      const check = validateCustomLayout(placed, level);
      if (!check.valid) {
        sound.play('serve_wrong');
        clearDesignSelection(check.reason ?? 'Bu yerleşim geçersiz!', true);
        return;
      }
      const remaining = owned - 1;
      progress = {
        ...progress,
        ownedAppliances: {
          ...progress.ownedAppliances,
          [placementAppliance]: remaining
        },
        customization: {
          ...progress.customization,
          customLayouts: {
            ...progress.customization.customLayouts,
            [designLevelId]: placed
          }
        }
      };
      saveProgress(progress);
      applyCustomizationPreview(state, designLevelId, progress.customization);
      clearDesignSelection(null, remaining > 0);
      sound.play('serve_ok');
      return;
    }

    if (hitChar === '1' || hitChar === '2' || hitChar === 'E') {
      sound.play('serve_wrong');
      clearDesignSelection(hitChar === 'E' ? 'Giriş kapısı taşınamaz!' : 'Şef başlangıç karosu taşınamaz!');
      return;
    }

    if (!selectedDesignTile) {
      selectedDesignTile = hit;
      scene.setDesignSelection(hit);
      const st = getStation(state, hit.gx, hit.gz);
      const applianceId = getApplianceIdFromChar(hitChar);
      hud.setDesignFeedback(getStationTurkishLabel(st), null, {
        canRotate: st?.type === 'conveyor',
        canRemove: applianceId !== null,
        placementAppliance: null
      });
      sound.play('pickup');
      return;
    }

    if (selectedDesignTile.gx === hit.gx && selectedDesignTile.gz === hit.gz) {
      clearDesignSelection(null);
      sound.play('drop');
      return;
    }

    const nextLayout = swapLayoutTiles(
      currentLayout,
      selectedDesignTile.gx,
      selectedDesignTile.gz,
      hit.gx,
      hit.gz
    );
    const check = validateCustomLayout(nextLayout, level);
    if (!check.valid) {
      sound.play('serve_wrong');
      clearDesignSelection(check.reason ?? 'Bu yerleşim geçersiz!');
      return;
    }

    progress = {
      ...progress,
      customization: {
        ...progress.customization,
        customLayouts: {
          ...progress.customization.customLayouts,
          [designLevelId]: nextLayout
        }
      }
    };
    saveProgress(progress);
    applyCustomizationPreview(state, designLevelId, progress.customization);
    clearDesignSelection(null);
    sound.play('serve_ok');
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
      accumulator = 0;
      const polled: PlayerInput = input.pollInput();
      if (state.phase === 'playing') {
        room.sendGuestInput(polled);
      }
    } else {
      const soloPaused = lobby.role === 'solo' && hud.isRecipeBookOpen();
      if (state.phase === 'playing' && !soloPaused) {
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
                  actionHeld: polled.actionHeld,
                  dashPressed: false
                }
          };
          if (guestPolled) {
            stepInputs[GUEST_PLAYER_ID] = firstSubstep
              ? guestPolled
              : {
                  moveX: guestPolled.moveX,
                  moveZ: guestPolled.moveZ,
                  actionPressed: false,
                  actionHeld: guestPolled.actionHeld,
                  dashPressed: false
                };
          }
          stepSimulation(state, FIXED_DT, stepInputs);
          firstSubstep = false;
          accumulator -= FIXED_DT;
        }
        if (
          firstSubstep &&
          (polled.actionPressed ||
            polled.dashPressed ||
            guestPolled?.actionPressed ||
            guestPolled?.dashPressed)
        ) {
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
        triggerHaptic(sfx);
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

      if (
        lobby.role === 'host' &&
        (state.phase === 'playing' ||
          state.phase === 'ended' ||
          state.phase === 'prep' ||
          state.phase === 'card_pick' ||
          state.phase === 'gameover' ||
          state.phase === 'franchise')
      ) {
        room.publishState(state, sfxList);
      }
    }

    const localId = lobby.role === 'guest' ? GUEST_PLAYER_ID : HOST_PLAYER_ID;
    const localPlayer = state.players[localId];
    if (localPlayer) {
      input.setActionContext(localPlayer.actionContext);
      input.setDashCooldown(localPlayer.dashCooldown ?? 0, DASH_COOLDOWN);
    } else {
      input.setActionContext('NONE');
      input.setDashCooldown(0, DASH_COOLDOWN);
    }

    scene.sync(state, dt);
    hud.update(state, progress, LEVELS, UPGRADES, APPLIANCES, lobby, project, currentFps);

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
