#!/usr/bin/env node
/**
 * Night Hours — Standalone Mobile & Cloud VM Host Agent
 * --------------------------------------------------------------------------
 * Connects a remote Android VM / physical phone over ADB to a Night Hours
 * signaling/backend server and forwards low-latency multi-touch + keymap events.
 *
 * Usage:
 *   SIGNALING_URL=http://127.0.0.1:3001 ADB_DEVICE=127.0.0.1:5555 node vm-host-agent.js
 */

import { io } from 'socket.io-client';
import { exec } from 'child_process';
import { getTouchSession } from './backend/src/services/touchBridge.js';
import { launchPackageOnVm } from './backend/src/services/vmManager.js';

const SIGNALING_URL = process.env.SIGNALING_URL || 'http://127.0.0.1:3001';
const ADB_DEVICE = process.env.ADB_DEVICE || '127.0.0.1:5555';

const MOBILE_PACKAGES = {
  'BGMI.exe': 'com.pubg.imobile',
  'FreeFire.exe': 'com.dts.freefiremax',
  'CODM.exe': 'com.activision.callofduty.shooter',
  'VALORANT.exe': 'com.riotgames.valorant.mobile',
  'r5apex.exe': 'com.ea.gp.apexlegendsmobilefps',
};

const ALL_ROOMS = [
  'game-bgmi',
  'game-freefire',
  'game-codm',
  'game-valorant',
  'game-apex',
  'game-playstore',
];

console.log('==========================================================');
console.log('  Night Hours — Mobile Cloud VM & Multi-Touch Host Agent');
console.log(`  Signaling Server : ${SIGNALING_URL}`);
console.log(`  Target ADB VM    : ${ADB_DEVICE}`);
console.log('==========================================================');

const socket = io(SIGNALING_URL, {
  transports: ['websocket', 'polling'],
  reconnection: true,
});

socket.on('connect', async () => {
  console.log(`[VM-Agent] Connected to Night Hours server (${socket.id})`);
  exec(`adb connect ${ADB_DEVICE}`, () => {});
  await getTouchSession(ADB_DEVICE).catch(() => {});
  ALL_ROOMS.forEach((roomId) => {
    socket.emit('join-room', { roomId, role: 'vm-agent' });
  });
});

socket.on('vm-launch-game', async ({ roomId, title, executable, androidPackage }) => {
  const pkg = androidPackage || MOBILE_PACKAGES[executable] || 'com.pubg.imobile';
  console.log(`[VM-Agent] Launching ${title || pkg} (${pkg}) on ${ADB_DEVICE}`);
  try {
    const res = await launchPackageOnVm(ADB_DEVICE, pkg);
    socket.emit('vm-agent-status', {
      roomId,
      status: res.launched ? 'launched' : 'not-installed',
      message: res.message,
    });
  } catch (err) {
    socket.emit('vm-agent-status', {
      roomId,
      status: 'error',
      message: err.message,
    });
  }
});

socket.on('vm-input', async (input) => {
  if (!input) return;
  try {
    const touch = await getTouchSession(ADB_DEVICE);
    if (input.type === 'keymap-tap' && typeof input.nx === 'number' && typeof input.ny === 'number') {
      touch.tap(input.nx, input.ny, input.slot ?? 4);
    } else if (input.type === 'keymap-down' && typeof input.nx === 'number' && typeof input.ny === 'number') {
      touch.emitTouchDown(input.slot ?? 4, input.nx, input.ny);
    } else if (input.type === 'keymap-up') {
      touch.emitTouchUp(input.slot ?? 4);
    } else if (input.type === 'keymap-joystick') {
      touch.setJoystick({
        dx: input.dx || 0,
        dy: input.dy || 0,
        sprinting: Boolean(input.sprinting),
        centerNx: input.nx ?? 0.124,
        centerNy: input.ny ?? 0.82,
      });
    } else if (input.type === 'keymap-swipe' && typeof input.x1 === 'number') {
      touch.swipe(input.x1, input.y1, input.x2, input.y2, input.duration || 120);
    }
  } catch {
    // Ignore transient ADB errors
  }
});

socket.on('disconnect', () => {
  console.log('[VM-Agent] Disconnected from server. Retrying...');
});
