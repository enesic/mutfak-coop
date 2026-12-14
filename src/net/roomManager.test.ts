import { describe, expect, it } from 'vitest';
import type { GameState } from '../types/game';
import { createInitialState, drainSfxQueue, startGame } from '../game/simulation';
import { getFirebaseDatabase, isFirebaseConfigured } from './firebaseConfig';
import {
  INPUT_SEND_INTERVAL_MS,
  RoomManager,
  STATE_PUBLISH_INTERVAL_MS,
  createMemoryBus,
  hydrateGameState,
  sanitizeForFirebase,
} from './roomManager';

describe('firebaseConfig', () => {
  it('reports unconfigured and returns null database when env vars are absent', () => {
    expect(isFirebaseConfigured()).toBe(false);
    expect(getFirebaseDatabase()).toBeNull();
  });
});

describe('sanitizeForFirebase & hydrateGameState', () => {
  it('strips undefined values and normalizes NaN/Infinity', () => {
    const dirty = {
      a: 1,
      b: undefined,
      c: Number.NaN,
      d: Number.POSITIVE_INFINITY,
      nested: { keep: 'ok', drop: undefined },
    };
    const clean = sanitizeForFirebase(dirty) as Record<string, unknown>;
    expect(clean).toEqual({ a: 1, c: 0, d: 0, nested: { keep: 'ok' } });
    expect('b' in clean).toBe(false);
  });

  it('restores empty arrays and null fields omitted by Firebase RTDB', () => {
    const base = createInitialState(1);
    const stripped = {
      ...base,
      orders: undefined,
      events: undefined,
      sfxQueue: undefined,
      pendingPlateReturns: undefined,
      stations: base.stations.map((s) => ({ ...s, item: undefined })),
      players: {
        p1: { ...base.players.p1, carrying: undefined, targetStationId: undefined },
      },
    };
    const hydrated = hydrateGameState(stripped);
    expect(hydrated.orders).toEqual([]);
    expect(hydrated.events).toEqual([]);
    expect(hydrated.sfxQueue).toEqual([]);
    expect(hydrated.pendingPlateReturns).toEqual([]);
    expect(hydrated.stations[0].item).toBeNull();
    expect(hydrated.players.p1.carrying).toBeNull();
    expect(hydrated.players.p1.targetStationId).toBeNull();
  });
});

describe('RoomManager (local transport)', () => {
  it('creates a 4-digit room code and lets a guest join', async () => {
    const bus = createMemoryBus();
    const host = new RoomManager({ transport: 'local', channelFactory: bus });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus });

    const hostUpdates: string[] = [];
    host.onChange((l) => hostUpdates.push(`${l.status}:${l.guestConnected}`));

    const code = await host.createRoom(2, 'Ali');
    expect(code).toMatch(/^\d{4}$/);
    expect(host.getState()).toMatchObject({
      role: 'host',
      transport: 'local',
      status: 'waiting',
      roomCode: code,
      hostName: 'Ali',
      guestConnected: false,
      selectedLevelId: 2,
    });

    const joined = await guest.joinRoom(code, 'Veli');
    expect(joined).toBe(true);
    expect(host.getState()).toMatchObject({
      status: 'ready',
      guestConnected: true,
      guestName: 'Veli',
    });
    expect(guest.getState()).toMatchObject({
      role: 'guest',
      status: 'ready',
      roomCode: code,
      hostName: 'Ali',
      guestName: 'Veli',
      guestConnected: true,
      selectedLevelId: 2,
      errorMessage: null,
    });
    expect(hostUpdates).toContain('ready:true');

    // Second guest should be rejected with "Oda dolu"
    const intruder = new RoomManager({ transport: 'local', channelFactory: bus });
    expect(await intruder.joinRoom(code, 'Üçüncü')).toBe(false);
    expect(intruder.getState().errorMessage).toBe('Oda dolu');
  });

  it('rejects invalid code formats and unknown room codes with Turkish errors', async () => {
    const bus = createMemoryBus();
    const guest = new RoomManager({ transport: 'local', channelFactory: bus, joinTimeoutMs: 40 });

    expect(await guest.joinRoom('12ab')).toBe(false);
    expect(guest.getState().status).toBe('error');
    expect(guest.getState().errorMessage).toBeTruthy();

    expect(await guest.joinRoom('9999')).toBe(false);
    expect(guest.getState().status).toBe('error');
    expect(guest.getState().errorMessage).toBe('Oda bulunamadı');
  });

  it('propagates level selection, match start, throttled snapshots, and buffered SFX', async () => {
    const bus = createMemoryBus();
    let clock = 1000;
    const host = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });

    const code = await host.createRoom(1);
    expect(await guest.joinRoom(code)).toBe(true);

    host.setSelectedLevel(4);
    expect(guest.getState().selectedLevelId).toBe(4);

    const received: GameState[] = [];
    guest.onRemoteState((st) => received.push(st));

    const gameState = createInitialState(4);
    startGame(gameState);
    host.startMatch(gameState);

    expect(host.getState().status).toBe('playing');
    expect(guest.getState().status).toBe('playing');
    expect(received).toHaveLength(1);
    expect(received[0].levelId).toBe(4);

    // Within 55ms throttle window: sfx pushed & drained locally must still be buffered for next send
    clock += 20;
    gameState.score = 40;
    gameState.sfxQueue.push('pickup');
    host.publishState(gameState);
    drainSfxQueue(gameState);
    expect(received).toHaveLength(1); // throttled

    clock += 20;
    gameState.sfxQueue.push('serve_ok');
    host.publishState(gameState);
    drainSfxQueue(gameState);
    expect(received).toHaveLength(1); // still within 55ms

    // Advance past 55ms -> snapshot transmits with both buffered SFX intact!
    clock += STATE_PUBLISH_INTERVAL_MS;
    gameState.score = 105;
    host.publishState(gameState);
    expect(received).toHaveLength(2);
    expect(received[1].score).toBe(105);
    expect(received[1].sfxQueue).toEqual(['pickup', 'serve_ok']);

    // Next publish has empty sfxQueue (no duplicate playback)
    clock += STATE_PUBLISH_INTERVAL_MS;
    host.publishState(gameState);
    expect(received).toHaveLength(3);
    expect(received[2].sfxQueue).toEqual([]);
  });

  it('transmits guest actionPressed via actionSeq as a single-frame rising edge', async () => {
    const bus = createMemoryBus();
    let clock = 5000;
    const host = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus, now: () => clock });

    const code = await host.createRoom(1);
    expect(await guest.joinRoom(code)).toBe(true);

    // Before any input arrives
    expect(host.consumeGuestInput()).toEqual({
      moveX: 0,
      moveZ: 0,
      actionPressed: false,
      actionHeld: false,
    });

    // Tap action + move right
    guest.sendGuestInput({ moveX: 0.75, moveZ: -0.25, actionPressed: true, actionHeld: true });
    const tick1 = host.consumeGuestInput();
    expect(tick1).toEqual({ moveX: 0.75, moveZ: -0.25, actionPressed: true, actionHeld: true });

    // Second simulation tick before next packet: actionPressed MUST be false, held & move preserved
    const tick2 = host.consumeGuestInput();
    expect(tick2).toEqual({ moveX: 0.75, moveZ: -0.25, actionPressed: false, actionHeld: true });

    // Another tap immediately fires even within 40ms input throttle
    clock += 10;
    guest.sendGuestInput({ moveX: 0.75, moveZ: -0.25, actionPressed: true, actionHeld: true });
    expect(host.consumeGuestInput().actionPressed).toBe(true);
    expect(host.consumeGuestInput().actionPressed).toBe(false);

    // Continuous movement update throttled at 40ms
    clock += 10;
    guest.sendGuestInput({ moveX: 0.5, moveZ: 0, actionPressed: false, actionHeld: true });
    expect(host.consumeGuestInput().moveX).toBe(0.75); // throttled

    clock += INPUT_SEND_INTERVAL_MS;
    guest.sendGuestInput({ moveX: 0.5, moveZ: 0, actionPressed: false, actionHeld: true });
    expect(host.consumeGuestInput().moveX).toBe(0.5);

    // Stopping sends immediately even within throttle window
    clock += 5;
    guest.sendGuestInput({ moveX: 0, moveZ: 0, actionPressed: false, actionHeld: false });
    expect(host.consumeGuestInput()).toEqual({
      moveX: 0,
      moveZ: 0,
      actionPressed: false,
      actionHeld: false,
    });
  });

  it('handles leaveRoom cleanly from both guest and host perspectives', async () => {
    const bus = createMemoryBus();
    const host = new RoomManager({ transport: 'local', channelFactory: bus });
    const guest = new RoomManager({ transport: 'local', channelFactory: bus });

    // 1) Guest leaves while in lobby -> host returns to waiting
    const code = await host.createRoom(1);
    expect(await guest.joinRoom(code)).toBe(true);
    await guest.leaveRoom();
    expect(guest.getState()).toMatchObject({ role: 'solo', status: 'idle', roomCode: null });
    expect(host.getState()).toMatchObject({ role: 'host', status: 'waiting', guestConnected: false });

    // 2) Guest rejoins, match starts, then host leaves -> guest sees disconnected
    expect(await guest.joinRoom(code)).toBe(true);
    const gs = createInitialState(1);
    startGame(gs);
    host.startMatch(gs);
    await host.leaveRoom();
    expect(host.getState()).toMatchObject({ role: 'solo', status: 'idle', roomCode: null });
    expect(guest.getState().status).toBe('disconnected');

    await guest.leaveRoom();
    expect(guest.getState().role).toBe('solo');
  });
});
