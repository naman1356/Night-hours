import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import SessionBookingPanel from '../components/SessionBookingPanel';
import VmLiveScreen from '../components/VmLiveScreen';
import { ARENA_GAMES, GAME_KEYMAP_PRESETS } from '../data/arenaPresets';
import { useGameStats } from '../hooks/useGameStats';
import { sessionsApi } from '../services/api';

const DEFAULT_SIGNALING =
  import.meta.env.VITE_SIGNALING_URL ||
  (window.location.port === '5173' ? window.location.origin : `http://${window.location.hostname}:3001`);

const RTC_CONFIG = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

function formatKeyLabel(code) {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  return code;
}

function getInitialKeymapForGame(presetKey) {
  try {
    const saved = localStorage.getItem(`nh_keymap_${presetKey}`);
    if (saved) return JSON.parse(saved);
  } catch {
    // Fallback to preset
  }
  return GAME_KEYMAP_PRESETS[presetKey] || GAME_KEYMAP_PRESETS.bgmi;
}

function NightArena() {
  const { updateStats } = useGameStats('arena');

  const [selectedGame, setSelectedGame] = useState(ARENA_GAMES[0]);
  const [vmProvider, setVmProvider] = useState('bluestacks'); // 'bluestacks' | 'nighthours-avd' | 'adb-remote' | 'webrtc-peer' | 'sim'
  const [selectedInstance, setSelectedInstance] = useState('Tiramisu64');
  const [selectedAvd, setSelectedAvd] = useState('NightHours_Gaming_VM');
  const [headlessAvd, setHeadlessAvd] = useState(true);
  const [remoteAddress, setRemoteAddress] = useState('127.0.0.1:5555');
  const [activeSerial, setActiveSerial] = useState(null);

  const [sessionStatus, setSessionStatus] = useState('ready'); // 'ready' | 'connecting' | 'active'
  const [streamQuality, setStreamQuality] = useState('1080p60');
  const [streamDims, setStreamDims] = useState({ width: 1920, height: 1080 });
  const [fpsMode, setFpsMode] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [aimSensitivity, setAimSensitivity] = useState(1.0);

  const [keymap, setKeymap] = useState(() => getInitialKeymapForGame(ARENA_GAMES[0].presetKey));
  const [showKeymapOverlay, setShowKeymapOverlay] = useState(true);
  const [editingKeymap, setEditingKeymap] = useState(false);
  const [rebindingId, setRebindingId] = useState(null);
  const [draggingId, setDraggingId] = useState(null);
  const [activeKeys, setActiveKeys] = useState({});
  const [joystickVec, setJoystickVec] = useState({ dx: 0, dy: 0, sprinting: false });
  const [scopeActive, setScopeActive] = useState(false);
  const [leanDir, setLeanDir] = useState(0);
  const [stance, setStance] = useState('STAND');
  const [activeSlot, setActiveSlot] = useState(1);
  const [touchRipples, setTouchRipples] = useState([]);
  const [inputCount, setInputCount] = useState(0);
  const [lastActionText, setLastActionText] = useState('Ready to connect VM');

  const [bootProgress, setBootProgress] = useState(0);
  const [bootStageText, setBootStageText] = useState('Initializing...');
  const [logs, setLogs] = useState([]);
  const [latency, setLatency] = useState(null);
  const [fps, setFps] = useState(60);
  const [sessionTime, setSessionTime] = useState(0);
  const [connectionState, setConnectionState] = useState('disconnected');
  const [backendOnline, setBackendOnline] = useState(true);
  const [vmTelemetry, setVmTelemetry] = useState({
    nodeId: 'CHECKING...',
    bluestacksRunning: false,
    cores: 8,
    cpuLoadPercent: 0,
    ramUsedGb: 0,
    ramTotalGb: 16,
  });
  const [inventory, setInventory] = useState(null);
  const [installedApps, setInstalledApps] = useState([]);
  const [servers, setServers] = useState([]);
  const [vmSessionId, setVmSessionId] = useState(null);
  const [hudStats, setHudStats] = useState({ score: 0, kills: 0, alive: 64, hp: 100, ammo: 30, maxAmmo: 30, statusBanner: '' });
  const [hasPeerStream, setHasPeerStream] = useState(false);
  const [webrtcRole, setWebrtcRole] = useState('viewer');
  const [textInputVal, setTextInputVal] = useState('');
  const [installingApk, setInstallingApk] = useState(false);
  const [error, setError] = useState(null);

  const stageWrapRef = useRef(null);
  const simCanvasRef = useRef(null);
  const videoRef = useRef(null);
  const socketRef = useRef(null);
  const rtcRef = useRef(null);
  const localStreamRef = useRef(null);
  const apkInputRef = useRef(null);
  const timerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const gameLoopRafRef = useRef(null);

  const keysRef = useRef({});
  const mouseRef = useRef({ x: 400, y: 215, down: false, clicked: false });
  const gameActionRef = useRef({
    reload: false,
    heal: false,
    nade: false,
    jump: 0,
    smoke: null,
    dash: 0,
    ultActive: false,
    spikeProgress: 0,
  });
  const stanceRef = useRef('STAND');
  const leanRef = useRef(0);
  const scopeRef = useRef(false);
  const slotRef = useRef(1);

  const addLog = useCallback((message, type = 'info') => {
    setLogs((prev) => [
      ...prev.slice(-99),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        message,
        type,
        time: new Date().toLocaleTimeString(),
      },
    ]);
  }, []);

  const refreshVmInventory = useCallback(async () => {
    try {
      const data = await sessionsApi.getVmStatus();
      setBackendOnline(!data?.offline);
      if (data?.telemetry) setVmTelemetry(data.telemetry);
      if (data?.inventory) setInventory(data.inventory);
      if (data?.servers) setServers(data.servers);

      const onlineSerial = data?.telemetry?.activeSerial;
      if (onlineSerial) {
        setActiveSerial((prev) => prev || onlineSerial);
        const appRes = await sessionsApi.getVmApps(onlineSerial).catch(() => null);
        if (appRes?.apps) setInstalledApps(appRes.apps);
      }
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    refreshVmInventory();
  }, [refreshVmInventory]);

  useEffect(() => {
    setKeymap(getInitialKeymapForGame(selectedGame.presetKey));
    setScopeActive(false);
    scopeRef.current = false;
    setLeanDir(0);
    leanRef.current = 0;
    setStance('STAND');
    stanceRef.current = 'STAND';
  }, [selectedGame.id, selectedGame.presetKey]);

  const getRoomId = useCallback((gameObj = selectedGame) => `game-${gameObj.id}`, [selectedGame]);

  const triggerTouchRipple = useCallback((xPercent, yPercent, label) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setTouchRipples((prev) => [...prev.slice(-8), { id, x: xPercent, y: yPercent, label }]);
    window.setTimeout(() => {
      setTouchRipples((prev) => prev.filter((r) => r.id !== id));
    }, 380);
  }, []);

  const emitVmInput = useCallback(
    (payload) => {
      setInputCount((c) => c + 1);
      if (socketRef.current?.connected) {
        socketRef.current.emit('vm-input', {
          roomId: getRoomId(),
          serial: activeSerial,
          androidPackage: selectedGame.androidPackage,
          ...payload,
        });
      }
    },
    [activeSerial, getRoomId, selectedGame.androidPackage]
  );

  const updateKeymapList = (nextMap) => {
    setKeymap(nextMap);
    localStorage.setItem(`nh_keymap_${selectedGame.presetKey}`, JSON.stringify(nextMap));
  };

  const resetDefaultKeymap = () => {
    const preset = GAME_KEYMAP_PRESETS[selectedGame.presetKey] || GAME_KEYMAP_PRESETS.bgmi;
    updateKeymapList(preset);
    addLog(`Reset ${selectedGame.title} keymap to calibrated preset`, 'system');
  };

  // Continuous WASD + Shift virtual joystick -> slot 0 multi-touch
  const syncJoystickFromKeys = useCallback(() => {
    const k = keysRef.current;
    let dx = 0;
    let dy = 0;
    if (k['KeyW'] || k['ArrowUp']) dy -= 1;
    if (k['KeyS'] || k['ArrowDown']) dy += 1;
    if (k['KeyA'] || k['ArrowLeft']) dx -= 1;
    if (k['KeyD'] || k['ArrowRight']) dx += 1;
    if (dx !== 0 && dy !== 0) {
      dx *= 0.7071;
      dy *= 0.7071;
    }
    const sprinting = Boolean(k['ShiftLeft'] || k['ShiftRight']) && (dx !== 0 || dy !== 0);
    setJoystickVec({ dx, dy, sprinting });

    const center = selectedGame.joystick || { x: 12.4, y: 82.0 };
    if (socketRef.current?.connected && activeSerial) {
      socketRef.current.emit('vm-joystick', {
        serial: activeSerial,
        dx,
        dy,
        sprinting,
        centerNx: center.x / 100,
        centerNy: center.y / 100,
      });
      setInputCount((c) => c + 1);
    }
  }, [activeSerial, selectedGame.joystick]);

  const executeMappedControl = useCallback(
    (control, isDown) => {
      if (!control) return;
      const slot = control.slot ?? 4;

      if (isDown) {
        triggerTouchRipple(control.x, control.y, control.label);
        setLastActionText(`${control.displayKey} → ${control.label} (${control.x.toFixed(1)}%, ${control.y.toFixed(1)}%)`);
      }

      if (socketRef.current?.connected && activeSerial) {
        if (control.holdable) {
          emitVmInput({
            type: isDown ? 'keymap-down' : 'keymap-up',
            slot,
            id: control.id,
            label: control.label,
            nx: control.x / 100,
            ny: control.y / 100,
          });
        } else if (isDown) {
          emitVmInput({
            type: 'keymap-tap',
            slot,
            id: control.id,
            label: control.label,
            nx: control.x / 100,
            ny: control.y / 100,
          });
        }
      }

      switch (control.id) {
        case 'fire':
          mouseRef.current.down = isDown;
          if (isDown) mouseRef.current.clicked = true;
          break;
        case 'scope':
          if (isDown) {
            setScopeActive((prev) => {
              const next = !prev;
              scopeRef.current = next;
              return next;
            });
          }
          break;
        case 'peekL':
          if (isDown) {
            setLeanDir((prev) => {
              const next = prev === -1 ? 0 : -1;
              leanRef.current = next;
              return next;
            });
          }
          break;
        case 'peekR':
          if (isDown) {
            setLeanDir((prev) => {
              const next = prev === 1 ? 0 : 1;
              leanRef.current = next;
              return next;
            });
          }
          break;
        case 'crouch':
          if (isDown) {
            setStance((prev) => {
              const next = prev === 'CROUCH' ? 'STAND' : 'CROUCH';
              stanceRef.current = next;
              return next;
            });
          }
          break;
        case 'prone':
          if (isDown) {
            setStance((prev) => {
              const next = prev === 'PRONE' ? 'STAND' : 'PRONE';
              stanceRef.current = next;
              return next;
            });
          }
          break;
        case 'jump':
        case 'abilityQ':
          if (isDown) {
            stanceRef.current = 'STAND';
            setStance('STAND');
            gameActionRef.current.jump = control.id === 'abilityQ' ? 28 : 18;
          }
          break;
        case 'abilityC':
          if (isDown) gameActionRef.current.smoke = { x: mouseRef.current.x, y: mouseRef.current.y, timer: 180 };
          break;
        case 'abilityE':
          if (isDown) gameActionRef.current.dash = 20;
          break;
        case 'ultX':
          if (isDown) gameActionRef.current.ultActive = !gameActionRef.current.ultActive;
          break;
        case 'spike':
          if (isDown) gameActionRef.current.spikeProgress = 100;
          break;
        case 'reload':
          if (isDown) gameActionRef.current.reload = true;
          break;
        case 'heal':
          if (isDown) gameActionRef.current.heal = true;
          break;
        case 'nade':
          if (isDown) gameActionRef.current.nade = true;
          break;
        case 'wpn1':
          if (isDown) {
            slotRef.current = 1;
            setActiveSlot(1);
          }
          break;
        case 'wpn2':
          if (isDown) {
            slotRef.current = 2;
            setActiveSlot(2);
          }
          break;
        default:
          break;
      }
    },
    [activeSerial, emitVmInput, triggerTouchRipple]
  );

  // Keyboard listener when active
  useEffect(() => {
    if (sessionStatus !== 'active') return undefined;

    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      if (rebindingId) {
        e.preventDefault();
        const newKey = e.code;
        const newDisplay = formatKeyLabel(newKey);
        const updated = keymap.map((item) => (item.id === rebindingId ? { ...item, key: newKey, displayKey: newDisplay } : item));
        updateKeymapList(updated);
        setRebindingId(null);
        addLog(`Rebound control to [${newDisplay}]`, 'success');
        return;
      }

      // F1 or Backquote toggles BGMI FPS Combat Mode
      if (e.code === 'F1' || e.code === 'Backquote') {
        e.preventDefault();
        setFpsMode((prev) => {
          const next = !prev;
          if (!next && socketRef.current?.connected && activeSerial) {
            socketRef.current.emit('vm-release-all', { serial: activeSerial });
          }
          addLog(next ? 'FPS Combat Mode enabled (Click screen to lock 360° mouse aim)' : 'Cursor Touch Mode enabled', 'system');
          return next;
        });
        return;
      }

      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }

      if (keysRef.current[e.code]) return;
      keysRef.current[e.code] = true;
      setActiveKeys({ ...keysRef.current });

      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        syncJoystickFromKeys();
        setLastActionText(`${formatKeyLabel(e.code)} → Virtual Thumbstick`);
      }

      const matched = keymap.find((k) => k.key === e.code);
      if (matched) {
        executeMappedControl(matched, true);
      }
    };

    const onKeyUp = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      keysRef.current[e.code] = false;
      setActiveKeys({ ...keysRef.current });

      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        syncJoystickFromKeys();
      }

      const matched = keymap.find((k) => k.key === e.code);
      if (matched) {
        executeMappedControl(matched, false);
      }
    };

    const onBlur = () => {
      keysRef.current = {};
      setActiveKeys({});
      setJoystickVec({ dx: 0, dy: 0, sprinting: false });
      if (socketRef.current?.connected && activeSerial) {
        socketRef.current.emit('vm-release-all', { serial: activeSerial });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [sessionStatus, keymap, rebindingId, activeSerial, syncJoystickFromKeys, executeMappedControl, addLog]);

  // Built-in 60 FPS Simulator loop (runs only in 'sim' mode)
  const startMobileVmSimulation = useCallback((gameObj) => {
    if (gameLoopRafRef.current) cancelAnimationFrame(gameLoopRafRef.current);
    const canvas = simCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    let score = 0;
    let kills = 0;
    let alive = gameObj.id === 'valorant' ? 5 : 64;
    let hp = 100;
    const maxAmmo = gameObj.id === 'valorant' ? 25 : 30;
    let ammo = maxAmmo;
    let recoilOffset = 0;
    let worldX = 0;
    let worldY = 0;
    let lastShotAt = 0;
    let statusBanner = '';
    let bannerTimer = 0;
    let lastTime = performance.now();
    let frameCounter = 0;
    let fpsTimer = performance.now();

    const enemies = Array.from({ length: 5 }, (_, i) => ({
      id: i,
      x: 140 + Math.random() * (W - 280),
      y: 120 + Math.random() * (H - 250),
      vx: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.4),
      hp: 100,
      maxHp: 100,
      shootTimer: 80 + Math.random() * 90,
    }));

    const particles = [];
    const lootCrates = [{ x: W * 0.66, y: H * 0.38 }];

    const addParticles = (x, y, color, count = 12) => {
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 1.5 + Math.random() * 4.5;
        particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color });
      }
    };

    const syncHud = () => {
      setHudStats({ score, kills, alive, hp: Math.max(0, Math.round(hp)), ammo, maxAmmo, statusBanner });
    };

    const render = (now) => {
      const dt = Math.min(32, now - lastTime) / 16.67;
      lastTime = now;
      frameCounter += 1;
      if (now - fpsTimer >= 1000) {
        setFps(Math.min(60, Math.max(54, frameCounter)));
        frameCounter = 0;
        fpsTimer = now;
      }

      const k = keysRef.current;
      const mouse = mouseRef.current;
      const isScoped = scopeRef.current;
      const lean = leanRef.current;
      const currentStance = stanceRef.current;

      if (bannerTimer > 0) {
        bannerTimer -= dt;
        if (bannerTimer <= 0) statusBanner = '';
      }

      if (gameActionRef.current.reload) {
        gameActionRef.current.reload = false;
        ammo = maxAmmo;
        statusBanner = 'RELOADED MAGAZINE';
        bannerTimer = 50;
        syncHud();
      }
      if (gameActionRef.current.heal) {
        gameActionRef.current.heal = false;
        hp = Math.min(100, hp + 35);
        statusBanner = '+35 HP FIRST AID';
        bannerTimer = 50;
        addParticles(W / 2, H - 60, '#74e7a8', 14);
        syncHud();
      }
      if (gameActionRef.current.spikeProgress > 0) {
        gameActionRef.current.spikeProgress = 0;
        score += 300;
        statusBanner = 'SPIKE PLANTED (+300 PTS)';
        bannerTimer = 90;
        addParticles(W * 0.66, H * 0.38, '#a78bfa', 24);
        syncHud();
      }
      if (gameActionRef.current.dash > 0) {
        gameActionRef.current.dash = Math.max(0, gameActionRef.current.dash - dt);
        worldX = (worldX + 14 * dt) % 60;
        statusBanner = 'TAILWIND DASH [E]';
        bannerTimer = 35;
      }
      if (gameActionRef.current.nade) {
        gameActionRef.current.nade = false;
        addParticles(mouse.x, mouse.y, '#f97316', 28);
        enemies.forEach((en) => {
          if (Math.hypot(en.x - mouse.x, en.y - mouse.y) < 130) en.hp -= 85;
        });
      }

      const speedMult =
        currentStance === 'PRONE'
          ? 0.45
          : currentStance === 'CROUCH'
            ? 0.7
            : k['ShiftLeft']
              ? gameObj.id === 'valorant'
                ? 0.55
                : 1.45
              : 1;
      let moveX = 0;
      let moveY = 0;
      if (k['KeyA'] || k['ArrowLeft']) moveX -= 3.2 * speedMult * dt;
      if (k['KeyD'] || k['ArrowRight']) moveX += 3.2 * speedMult * dt;
      if (k['KeyW'] || k['ArrowUp']) moveY -= 3.2 * speedMult * dt;
      if (k['KeyS'] || k['ArrowDown']) moveY += 3.2 * speedMult * dt;

      worldX = (worldX - moveX) % 60;
      worldY = (worldY - moveY) % 60;
      if (gameActionRef.current.jump > 0) gameActionRef.current.jump = Math.max(0, gameActionRef.current.jump - dt);
      const jumpOffset = Math.sin((gameActionRef.current.jump / 28) * Math.PI) * 32;

      ctx.save();
      if (isScoped || lean !== 0) {
        ctx.translate(mouse.x, mouse.y);
        if (lean !== 0) ctx.rotate(lean * 0.11);
        if (isScoped) ctx.scale(1.45, 1.45);
        ctx.translate(-mouse.x, -mouse.y);
      }

      const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.48);
      if (gameObj.id === 'bgmi' || gameObj.id === 'freefire') {
        skyGrad.addColorStop(0, '#0f243c');
        skyGrad.addColorStop(1, '#1e3a5f');
      } else {
        skyGrad.addColorStop(0, '#14112e');
        skyGrad.addColorStop(1, '#2b1f52');
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H * 0.48 + jumpOffset);

      const groundGrad = ctx.createLinearGradient(0, H * 0.48, 0, H);
      groundGrad.addColorStop(0, gameObj.id === 'bgmi' ? '#1b2e1e' : '#12162d');
      groundGrad.addColorStop(1, gameObj.id === 'bgmi' ? '#0e1912' : '#080a16');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, H * 0.48 + jumpOffset, W, H);

      ctx.strokeStyle = 'rgba(143, 234, 255, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = (worldX % 60) - 60; gx < W + 60; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, H * 0.48 + jumpOffset);
        ctx.lineTo((gx - W / 2) * 1.8 + W / 2, H);
        ctx.stroke();
      }
      for (let gy = H * 0.5 + (((worldY % 40) + 40) % 40); gy < H; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy + jumpOffset);
        ctx.lineTo(W, gy + jumpOffset);
        ctx.stroke();
      }

      lootCrates.forEach((crate) => {
        const cx = crate.x + worldX * 0.4;
        const cy = crate.y + jumpOffset;
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(cx - 18, cy - 14, 36, 18);
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(cx - 18, cy + 4, 36, 10);
        if (k['KeyF']) {
          score += 50;
          ammo = maxAmmo;
          hp = Math.min(100, hp + 15);
          statusBanner = 'LOOTED SUPPLY CRATE';
          bannerTimer = 40;
          addParticles(cx, cy, '#fde047', 10);
          syncHud();
        }
      });

      const fireRateMs = slotRef.current === 1 ? 115 : 190;
      if ((mouse.down || mouse.clicked) && now - lastShotAt >= fireRateMs) {
        lastShotAt = now;
        if (ammo <= 0) {
          ammo = maxAmmo;
        } else {
          if (!gameActionRef.current.ultActive) ammo -= 1;
          recoilOffset = Math.min(18, recoilOffset + (isScoped ? 2.2 : 4.2));
          const aimX = mouse.x;
          const aimY = mouse.y - recoilOffset;
          addParticles(aimX, aimY, '#fde047', 5);

          for (let i = enemies.length - 1; i >= 0; i--) {
            const en = enemies[i];
            const ex = en.x;
            const ey = en.y + jumpOffset;
            const distHead = Math.hypot(aimX - ex, aimY - (ey - 16));
            const distBody = Math.hypot(aimX - ex, aimY - ey);
            if (distHead <= 14 || distBody <= 24) {
              const isHead = distHead <= 14;
              en.hp -= isHead ? 100 : 45;
              addParticles(aimX, aimY, isHead ? '#ef4444' : '#fbbf24', isHead ? 16 : 8);
              if (en.hp <= 0) {
                kills += 1;
                alive = Math.max(1, alive - 1);
                score += isHead ? 180 : 120;
                statusBanner = isHead ? 'HEADSHOT (+180)' : 'ELIMINATION (+120)';
                bannerTimer = 45;
                en.x = 120 + Math.random() * (W - 240);
                en.y = 110 + Math.random() * (H - 230);
                en.hp = 100;
              }
              break;
            }
          }
          syncHud();
        }
      }

      recoilOffset = Math.max(0, recoilOffset - 0.6 * dt);

      enemies.forEach((en) => {
        en.x += (en.vx - moveX * 0.35) * dt;
        if (en.x < 90 || en.x > W - 90) en.vx *= -1;
        const ex = en.x;
        const ey = en.y + jumpOffset;
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(ex - 13, ey - 8, 26, 32, 6);
        ctx.fill();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ex, ey - 16, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(ex - 20, ey - 34, 40, 5);
        ctx.fillStyle = en.hp > 40 ? '#22c55e' : '#ef4444';
        ctx.fillRect(ex - 20, ey - 34, 40 * Math.max(0, en.hp / en.maxHp), 5);
      });

      for (let p = particles.length - 1; p >= 0; p--) {
        const pt = particles[p];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= 0.04 * dt;
        if (pt.life <= 0) {
          particles.splice(p, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      const cx = mouse.x;
      const cy = mouse.y - recoilOffset;
      ctx.strokeStyle = isScoped ? '#ef4444' : '#74e7a8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, isScoped ? 68 : 8 + recoilOffset * 0.5, 0, Math.PI * 2);
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(cx - 5, cy);
      ctx.moveTo(cx + 5, cy);
      ctx.lineTo(cx + 18, cy);
      ctx.moveTo(cx, cy - 18);
      ctx.lineTo(cx, cy - 5);
      ctx.moveTo(cx, cy + 5);
      ctx.lineTo(cx, cy + 18);
      ctx.stroke();

      mouse.clicked = false;
      gameLoopRafRef.current = requestAnimationFrame(render);
    };

    syncHud();
    gameLoopRafRef.current = requestAnimationFrame(render);
  }, []);

  useEffect(() => {
    if (sessionStatus === 'active' && vmProvider === 'sim') {
      startMobileVmSimulation(selectedGame);
    } else if (gameLoopRafRef.current) {
      cancelAnimationFrame(gameLoopRafRef.current);
      gameLoopRafRef.current = null;
    }
    return () => {
      if (gameLoopRafRef.current) cancelAnimationFrame(gameLoopRafRef.current);
    };
  }, [sessionStatus, vmProvider, selectedGame, startMobileVmSimulation]);

  // Real Socket.IO + WebRTC Peer Connection + RTT Ping setup
  const setupSocketAndWebRtc = useCallback(
    (role = 'viewer', gameObj = selectedGame) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      if (rtcRef.current) {
        rtcRef.current.close();
        rtcRef.current = null;
      }
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);

      const roomId = getRoomId(gameObj);
      const socket = io(DEFAULT_SIGNALING, {
        transports: ['websocket', 'polling'],
        reconnection: true,
      });

      const createPeerConnection = () => {
        if (rtcRef.current) rtcRef.current.close();
        const pc = new RTCPeerConnection(RTC_CONFIG);
        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            socket.emit('candidate', { roomId, candidate: ev.candidate });
          }
        };
        pc.ontrack = (ev) => {
          if (ev.streams && ev.streams[0]) {
            localStreamRef.current = ev.streams[0];
            setHasPeerStream(true);
            if (videoRef.current) videoRef.current.srcObject = ev.streams[0];
          }
        };
        pc.onconnectionstatechange = () => {
          setConnectionState(pc.connectionState);
        };
        rtcRef.current = pc;
        return pc;
      };

      socket.on('connect', () => {
        setConnectionState('connected');
        socket.emit('join-room', { roomId, role });

        const measurePing = () => {
          const sentAt = performance.now();
          socket.emit('vm-ping', Date.now(), (res) => {
            const rtt = Math.max(1, Math.round(performance.now() - sentAt));
            setLatency(rtt);
            if (res?.telemetry) setVmTelemetry(res.telemetry);
          });
        };
        measurePing();
        pingTimerRef.current = setInterval(measurePing, 3000);
      });

      socket.on('vm-telemetry', (telemetry) => {
        if (telemetry) setVmTelemetry(telemetry);
      });

      socket.on('vm-agent-status', ({ message }) => {
        if (message) addLog(message, 'success');
      });

      // WebRTC Signaling handlers
      socket.on('viewer-joined', async () => {
        if (role !== 'host' || !localStreamRef.current) return;
        const pc = createPeerConnection();
        localStreamRef.current.getTracks().forEach((t) => pc.addTrack(t, localStreamRef.current));
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('offer', { roomId, offer: pc.localDescription });
        addLog('Sent WebRTC offer to remote viewer', 'network');
      });

      socket.on('offer', async ({ offer }) => {
        if (!offer || role === 'host') return;
        const pc = createPeerConnection();
        await pc.setRemoteDescription(offer);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('answer', { roomId, answer: pc.localDescription });
        addLog('WebRTC peer stream connected', 'success');
      });

      socket.on('answer', async ({ answer }) => {
        if (rtcRef.current && answer) {
          await rtcRef.current.setRemoteDescription(answer);
        }
      });

      socket.on('candidate', async ({ candidate }) => {
        if (rtcRef.current && candidate) {
          try {
            await rtcRef.current.addIceCandidate(candidate);
          } catch {
            // Ignore late ICE candidates
          }
        }
      });

      socket.on('host-disconnected', () => {
        setHasPeerStream(false);
        addLog('WebRTC host disconnected', 'warning');
      });

      socketRef.current = socket;
      return socket;
    },
    [addLog, getRoomId, selectedGame]
  );

  // Boot & connect real VM (BlueStacks Air OR NightHours Own AVD OR Remote ADB) and launch game
  const launchVmSession = async (overrideGame = selectedGame) => {
    setError(null);
    setSessionStatus('connecting');
    setBootProgress(15);
    setLogs([]);

    if (vmProvider === 'sim') {
      setBootProgress(100);
      setBootStageText('Starting 60 FPS Keymap Trainer');
      setSessionStatus('active');
      setConnectionState('connected');
      setSessionTime(0);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => setSessionTime((t) => t + 1), 1000);
      addLog(`Started built-in 60 FPS Keymap Trainer for ${overrideGame.title}`, 'success');
      return;
    }

    if (vmProvider === 'webrtc-peer') {
      setBootProgress(60);
      setBootStageText('Connecting WebRTC P2P signaling room...');
      setupSocketAndWebRtc(webrtcRole, overrideGame);
      setBootProgress(100);
      setSessionStatus('active');
      setSessionTime(0);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => setSessionTime((t) => t + 1), 1000);
      addLog(`Joined WebRTC room ${getRoomId(overrideGame)} as ${webrtcRole.toUpperCase()}`, 'success');
      return;
    }

    try {
      const providerLabel =
        vmProvider === 'bluestacks'
          ? `BlueStacks Air (${selectedInstance})`
          : vmProvider === 'nighthours-avd'
            ? `NightHours Custom VM (${selectedAvd})`
            : `Remote ADB (${remoteAddress})`;

      setBootStageText(`Booting & connecting ${providerLabel}...`);
      addLog(`Connecting to ${providerLabel}...`, 'system');
      setBootProgress(35);

      const bootRes = await sessionsApi.bootVm({
        provider: vmProvider,
        instanceName: selectedInstance,
        avdName: selectedAvd,
        remoteAddress,
        headless: headlessAvd,
      });

      if (bootRes.adbEnabledNote) addLog(bootRes.adbEnabledNote, 'success');
      addLog(bootRes.message || `VM online on ${bootRes.serial}`, 'success');
      setActiveSerial(bootRes.serial);
      if (bootRes.display?.width && bootRes.display?.height) {
        setStreamDims({ width: bootRes.display.width, height: bootRes.display.height });
      }
      if (bootRes.apps) setInstalledApps(bootRes.apps);
      if (bootRes.telemetry) setVmTelemetry(bootRes.telemetry);
      if (bootRes.inventory) setInventory(bootRes.inventory);

      setBootProgress(72);
      setBootStageText(`Launching ${overrideGame.title} (${overrideGame.androidPackage})...`);

      const provRes = await sessionsApi.provisionVm({
        game: overrideGame.title,
        androidPackage: overrideGame.androidPackage,
        quality: streamQuality,
        provider: vmProvider,
        instanceName: selectedInstance,
        avdName: selectedAvd,
        remoteAddress,
        serial: bootRes.serial,
        headless: headlessAvd,
      });

      if (provRes.session?.sessionId) setVmSessionId(provRes.session.sessionId);
      if (provRes.display?.width && provRes.display?.height) {
        setStreamDims({ width: provRes.display.width, height: provRes.display.height });
      }
      if (provRes.launch?.launched) {
        addLog(`Launched ${overrideGame.androidPackage} inside ${bootRes.serial}`, 'success');
      } else if (provRes.launch?.message) {
        addLog(provRes.launch.message, 'warning');
      }

      setBootProgress(100);
      setSessionStatus('active');
      setupSocketAndWebRtc('viewer', overrideGame);
      setSessionTime(0);
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = setInterval(() => setSessionTime((t) => t + 1), 1000);
      addLog(`Live H.264 / Touch Bridge streaming active on ${bootRes.serial}`, 'success');
    } catch (err) {
      setSessionStatus('ready');
      setError(err.message || 'Failed to connect VM');
      addLog(err.message || 'VM boot failed', 'error');
    }
  };

  // Optional 60 FPS Native Window Broadcast (getDisplayMedia -> WebRTC Host!)
  const startWindowCaptureBroadcast = async () => {
    try {
      addLog('Select BlueStacks or Game Window to stream at 60 FPS with Audio...', 'system');
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60, max: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: true,
      });
      localStreamRef.current = stream;
      setHasPeerStream(true);
      setVmProvider('webrtc-peer');
      setWebrtcRole('host');
      setSessionStatus('active');
      const socket = setupSocketAndWebRtc('host', selectedGame);
      if (videoRef.current) videoRef.current.srcObject = stream;
      addLog('Broadcasting live window over WebRTC Host!', 'success');
      stream.getVideoTracks()[0].onended = () => {
        setHasPeerStream(false);
        socket?.disconnect();
        addLog('Window capture stopped', 'warning');
      };
    } catch (err) {
      addLog(`Window capture cancelled (${err.message})`, 'warning');
    }
  };

  const endSession = () => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    if (gameLoopRafRef.current) cancelAnimationFrame(gameLoopRafRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    if (pingTimerRef.current) clearInterval(pingTimerRef.current);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setHasPeerStream(false);

    if (rtcRef.current) {
      rtcRef.current.close();
      rtcRef.current = null;
    }
    if (socketRef.current) {
      if (activeSerial) socketRef.current.emit('vm-release-all', { serial: activeSerial });
      socketRef.current.emit('vm-stream-stop');
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    if (hudStats.score > 0 || sessionTime >= 10) {
      const earned = hudStats.score > 0 ? hudStats.score : Math.max(25, Math.round(sessionTime * 2));
      updateStats(earned, Math.max(1, hudStats.kills || 1), earned);
    }

    if (vmSessionId || activeSerial) {
      sessionsApi.terminateVm(vmSessionId, activeSerial).catch(() => {});
      setVmSessionId(null);
    }
    setSessionStatus('ready');
    setFpsMode(false);
    setConnectionState('disconnected');
    addLog('VM session ended cleanly', 'warning');
  };

  const handleStopOwnVm = async () => {
    if (!activeSerial) return;
    endSession();
    try {
      await sessionsApi.stopVm(activeSerial);
      addLog(`Stopped/disconnected VM ${activeSerial}`, 'system');
      setActiveSerial(null);
      await refreshVmInventory();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDirectTouch = (action, nx, ny, button = 0) => {
    if (vmProvider === 'sim') {
      mouseRef.current.x = nx * 800;
      mouseRef.current.y = ny * 430;
      if (action === 'sim-down') {
        const id = button === 2 ? 'scope' : 'fire';
        const ctrl = keymap.find((k) => k.id === id);
        if (ctrl) executeMappedControl(ctrl, true);
      } else if (action === 'sim-up' && button === 0) {
        mouseRef.current.down = false;
      }
      return;
    }

    if (!socketRef.current?.connected || !activeSerial) return;
    if (action === 'down') {
      triggerTouchRipple(nx * 100, ny * 100, 'Tap');
      setLastActionText(`Touch (${Math.round(nx * streamDims.width)}, ${Math.round(ny * streamDims.height)})`);
    }
    socketRef.current.emit('vm-touch', {
      serial: activeSerial,
      action,
      slot: 3,
      nx,
      ny,
    });
    setInputCount((c) => c + 1);
  };

  const handleAimDelta = (dx, dy) => {
    if (!socketRef.current?.connected || !activeSerial) return;
    socketRef.current.emit('vm-aim-delta', { serial: activeSerial, dx, dy });
    setInputCount((c) => c + 1);
  };

  const handleFpsMouseAction = (button, isDown) => {
    if (button === 0) {
      const fireCtrl = keymap.find((k) => k.id === 'fire');
      if (fireCtrl) executeMappedControl(fireCtrl, isDown);
    } else if (button === 2 && isDown) {
      if (fpsMode) {
        const scopeCtrl = keymap.find((k) => k.id === 'scope');
        if (scopeCtrl) executeMappedControl(scopeCtrl, true);
      } else {
        // Right-click in cursor mode triggers Android Back!
        sendAndroidKey('KEYCODE_BACK');
      }
    }
  };

  const sendAndroidKey = (keycode) => {
    if (!socketRef.current?.connected || !activeSerial) return;
    socketRef.current.emit('vm-keyevent', { serial: activeSerial, keycode });
    setLastActionText(`Android Key → ${keycode}`);
  };

  const handleSendTextToVm = (e) => {
    e.preventDefault();
    if (!textInputVal.trim() || !socketRef.current?.connected || !activeSerial) return;
    socketRef.current.emit('vm-text', { serial: activeSerial, text: textInputVal });
    addLog(`Typed text into VM: "${textInputVal}"`, 'system');
    setTextInputVal('');
  };

  const handleApkUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!activeSerial) {
      setError('Connect a VM first before installing an APK.');
      return;
    }
    setInstallingApk(true);
    addLog(`Installing ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB) onto ${activeSerial}...`, 'system');
    try {
      const res = await sessionsApi.installApk(activeSerial, file);
      if (res.apps) setInstalledApps(res.apps);
      addLog(`Successfully installed ${file.name} on ${activeSerial}!`, 'success');
    } catch (err) {
      setError(err.message);
      addLog(`APK install failed: ${err.message}`, 'error');
    } finally {
      setInstallingApk(false);
    }
  };

  const handleSwitchGame = async (game) => {
    setSelectedGame(game);
    if (sessionStatus === 'active' && activeSerial && vmProvider !== 'sim' && vmProvider !== 'webrtc-peer') {
      try {
        const res = await sessionsApi.provisionVm({
          game: game.title,
          androidPackage: game.androidPackage,
          quality: streamQuality,
          provider: vmProvider,
          serial: activeSerial,
        });
        if (res.launch?.launched) {
          addLog(`Switched VM app to ${game.title} (${game.androidPackage})`, 'success');
        } else if (res.launch?.message) {
          addLog(res.launch.message, 'warning');
        }
      } catch (err) {
        addLog(`Could not switch app: ${err.message}`, 'error');
      }
    }
  };

  const handleKeymapStageDrag = (e) => {
    if (!editingKeymap || !draggingId || !stageWrapRef.current) return;
    const target = stageWrapRef.current.querySelector('.vm-aspect-box') || stageWrapRef.current;
    const rect = target.getBoundingClientRect();
    const nx = Math.max(3, Math.min(97, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const ny = Math.max(4, Math.min(96, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    const next = keymap.map((item) => (item.id === draggingId ? { ...item, x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) } : item));
    updateKeymapList(next);
  };

  const toggleFullscreen = () => {
    if (!stageWrapRef.current) return;
    if (!document.fullscreenElement) {
      stageWrapRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  useEffect(() => {
    return () => {
      if (gameLoopRafRef.current) cancelAnimationFrame(gameLoopRafRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (rtcRef.current) rtcRef.current.close();
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, []);

  const bsInstances = inventory?.bluestacks?.instances || [];
  const avds = inventory?.nightHoursAvd?.avds || [];
  const installedSet = new Set(installedApps.map((a) => a.package));
  const displayMode = vmProvider === 'sim' ? 'sim' : vmProvider === 'webrtc-peer' ? 'webrtc-peer' : 'adb-stream';

  return (
    <section className="arena-page">
      <div className="arena-page-heading">
        <div>
          <p className="eyebrow">NIGHT ARENA · CLOUD VM & BGMI STREAMING ENGINE</p>
          <h1>Your Gaming VM,<br /><span>inside your browser.</span></h1>
          <p>
            Connect directly to <strong>BlueStacks Air</strong> (with BGMI ready), boot our own{' '}
            <strong>NightHours ARM64 Gaming VM</strong>, or stream over <strong>WebRTC P2P</strong> — with live H.264 video,
            16-slot multi-touch controls, and calibrated BGMI mouse aim.
          </p>
        </div>
        <div className={`session-badge ${sessionStatus} ${backendOnline ? 'connected' : ''}`}>
          <span />
          {!backendOnline
            ? 'BACKEND OFFLINE (:3001)'
            : activeSerial
              ? `VM LIVE · ${activeSerial}`
              : vmTelemetry.bluestacksRunning
                ? 'BLUESTACKS READY · :5555'
                : 'VM STANDBY · READY TO BOOT'}
        </div>
      </div>

      {/* Unified VM Provider & Display Configurator */}
      <div className="vm-config-bar">
        <div className="vm-config-group">
          <span className="toolbar-label">VM RUNTIME</span>
          <div className="toolbar-pills">
            <button
              type="button"
              className={`toolbar-pill ${vmProvider === 'bluestacks' ? 'active' : ''}`}
              onClick={() => setVmProvider('bluestacks')}
            >
              🔵 BlueStacks Air {bsInstances.some((i) => i.online) ? '●' : ''}
            </button>
            <button
              type="button"
              className={`toolbar-pill ${vmProvider === 'nighthours-avd' ? 'active' : ''}`}
              onClick={() => setVmProvider('nighthours-avd')}
            >
              ⚡ NightHours Own VM (ARM64)
            </button>
            <button
              type="button"
              className={`toolbar-pill ${vmProvider === 'adb-remote' ? 'active' : ''}`}
              onClick={() => setVmProvider('adb-remote')}
            >
              🔌 Remote / Wi-Fi ADB
            </button>
            <button
              type="button"
              className={`toolbar-pill ${vmProvider === 'webrtc-peer' ? 'active' : ''}`}
              onClick={() => setVmProvider('webrtc-peer')}
            >
              🌐 WebRTC P2P
            </button>
            <button
              type="button"
              className={`toolbar-pill ${vmProvider === 'sim' ? 'active' : ''}`}
              onClick={() => setVmProvider('sim')}
            >
              🎮 60 FPS Trainer
            </button>
          </div>
        </div>

        <div className="vm-config-group">
          {vmProvider === 'bluestacks' && bsInstances.length > 0 && (
            <select
              className="quality-select"
              value={selectedInstance}
              onChange={(e) => setSelectedInstance(e.target.value)}
              aria-label="Select BlueStacks instance"
            >
              {bsInstances.map((inst) => (
                <option key={inst.instanceName} value={inst.instanceName}>
                  {inst.label} (:{inst.adbPort}) {inst.online ? '✓ Online' : ''}
                </option>
              ))}
            </select>
          )}

          {vmProvider === 'nighthours-avd' && (
            <>
              <select
                className="quality-select"
                value={selectedAvd}
                onChange={(e) => setSelectedAvd(e.target.value)}
                aria-label="Select Android VM image"
              >
                <option value="NightHours_Gaming_VM">NightHours Gaming VM (1080p Landscape)</option>
                {avds
                  .filter((a) => a.avdName !== 'NightHours_Gaming_VM')
                  .map((a) => (
                    <option key={a.avdName} value={a.avdName}>
                      {a.avdName} ({a.resolution})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className={`toolbar-pill ${headlessAvd ? 'active' : ''}`}
                onClick={() => setHeadlessAvd((v) => !v)}
                title="Headless runs VM purely inside this webpage without opening a separate window"
              >
                {headlessAvd ? '🖥️ Embedded Headless' : '🪟 Desktop Window'}
              </button>
            </>
          )}

          {vmProvider === 'adb-remote' && (
            <input
              type="text"
              className="vm-endpoint-input"
              value={remoteAddress}
              onChange={(e) => setRemoteAddress(e.target.value)}
              placeholder="192.168.1.50:5555"
              aria-label="Remote ADB host:port"
            />
          )}

          {vmProvider === 'webrtc-peer' && (
            <div className="toolbar-pills">
              <button
                type="button"
                className={`toolbar-pill ${webrtcRole === 'viewer' ? 'active' : ''}`}
                onClick={() => setWebrtcRole('viewer')}
              >
                Viewer
              </button>
              <button
                type="button"
                className={`toolbar-pill ${webrtcRole === 'host' ? 'active' : ''}`}
                onClick={() => setWebrtcRole('host')}
              >
                Host
              </button>
            </div>
          )}

          <select
            className="quality-select"
            value={streamQuality}
            onChange={(e) => setStreamQuality(e.target.value)}
            aria-label="Stream quality"
          >
            <option value="720p60">720p60 Low-Latency</option>
            <option value="1080p60">900p60 Balanced</option>
            <option value="4k60">1080p60 Ultra</option>
          </select>
        </div>
      </div>

      {/* Controls & Keymapper Toolbar */}
      <div className="vm-config-bar" style={{ padding: '10px 18px' }}>
        <div className="vm-config-group">
          <span className="toolbar-label">INPUT MODE</span>
          <div className="toolbar-pills">
            <button
              type="button"
              className={`toolbar-pill ${!fpsMode ? 'active' : ''}`}
              onClick={() => setFpsMode(false)}
            >
              🖱️ Cursor Touch (Menus)
            </button>
            <button
              type="button"
              className={`toolbar-pill ${fpsMode ? 'active' : ''}`}
              onClick={() => setFpsMode(true)}
            >
              🎯 FPS Aim Lock [F1]
            </button>
          </div>
          {fpsMode && (
            <label className="sens-slider-wrap">
              <span>AIM {aimSensitivity.toFixed(1)}x</span>
              <input
                type="range"
                min="0.4"
                max="2.5"
                step="0.1"
                value={aimSensitivity}
                onChange={(e) => setAimSensitivity(Number(e.target.value))}
              />
            </label>
          )}
        </div>

        <div className="vm-config-group">
          <span className="toolbar-label">KEYMAPPER HUD</span>
          <div className="toolbar-pills">
            <button
              type="button"
              className={`toolbar-pill ${showKeymapOverlay ? 'active' : ''}`}
              onClick={() => setShowKeymapOverlay((v) => !v)}
            >
              👁️ {showKeymapOverlay ? 'HUD On' : 'HUD Off'}
            </button>
            <button
              type="button"
              className={`toolbar-pill ${editingKeymap ? 'active' : ''}`}
              onClick={() => {
                setEditingKeymap((v) => !v);
                setRebindingId(null);
              }}
            >
              🛠️ {editingKeymap ? 'Done Editing' : 'Edit / Drag Keys'}
            </button>
            {editingKeymap && (
              <button type="button" className="toolbar-pill" onClick={resetDefaultKeymap}>
                ↺ Reset Preset
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="arena-dashboard">
        {/* Game Library + Discovered VM Apps + APK Sideload */}
        <div className="game-library">
          <div className="panel-title">
            <span>BGMI & ARENA PRESETS</span>
            <small>{activeSerial || vmProvider.toUpperCase()}</small>
          </div>
          {ARENA_GAMES.map((game) => {
            const isInstalled = installedSet.has(game.androidPackage);
            return (
              <button
                key={game.id}
                type="button"
                className={`arena-game ${game.accent} ${selectedGame.id === game.id ? 'selected' : ''}`}
                onClick={() => handleSwitchGame(game)}
              >
                <i>{game.icon}</i>
                <span>
                  <strong>
                    {game.title}{' '}
                    {isInstalled && <em className="installed-tag">READY</em>}
                  </strong>
                  <small>{game.presetName}</small>
                </span>
                <b>›</b>
              </button>
            );
          })}

          <div className="vm-apps-drawer">
            <div className="panel-title" style={{ marginTop: '18px', marginBottom: '10px' }}>
              <span>VM INSTALLED APPS ({installedApps.length})</span>
              <button type="button" className="mini-link-btn" onClick={refreshVmInventory}>
                ↻ Sync
              </button>
            </div>
            <div className="vm-app-chips">
              {installedApps.slice(0, 8).map((app) => (
                <button
                  key={app.package}
                  type="button"
                  className="vm-app-chip"
                  onClick={() =>
                    handleSwitchGame({
                      id: app.preset || 'bgmi',
                      title: app.title,
                      androidPackage: app.package,
                      presetKey: app.preset || 'bgmi',
                      presetName: `${app.title} Keymap`,
                      joystick: { x: 12.4, y: 82.0 },
                      accent: 'cyan',
                      icon: '📱',
                      controls: 'WASD Move · F1 FPS Aim Lock · Click screen for direct touch',
                    })
                  }
                >
                  {app.title}
                </button>
              ))}
              {installedApps.length === 0 && (
                <span className="vm-apps-empty">Boot/connect a VM to discover installed APKs</span>
              )}
            </div>
            <input
              ref={apkInputRef}
              type="file"
              accept=".apk"
              style={{ display: 'none' }}
              onChange={handleApkUpload}
            />
            <button
              type="button"
              className="outline-button"
              style={{ width: '100%', marginTop: '10px', padding: '9px 14px', fontSize: '.82rem' }}
              onClick={() => apkInputRef.current?.click()}
              disabled={installingApk}
            >
              {installingApk ? 'Installing APK…' : '📦 Sideload .APK onto VM'}
            </button>
          </div>
        </div>

        {/* Main Streaming Viewport & Controls */}
        <div className="session-panel">
          <div className="panel-title">
            <span>
              {activeSerial ? `LIVE VM · ${activeSerial}` : `TARGET · ${selectedGame.androidPackage}`}
            </span>
            <small>
              {editingKeymap
                ? '● DRAG NODES TO MATCH YOUR GAME HUD OR CLICK TO REBIND'
                : `● ${lastActionText} (${inputCount} EVENTS)`}
            </small>
          </div>

          <div
            ref={stageWrapRef}
            className={`game-display ${selectedGame.accent} ${sessionStatus === 'active' ? 'is-live' : ''}`}
            onMouseMove={handleKeymapStageDrag}
            onMouseUp={() => setDraggingId(null)}
          >
            {sessionStatus === 'connecting' && (
              <div className="boot-overlay">
                <div className="boot-progress-ring" style={{ '--progress': `${bootProgress}%` }}>
                  <span className="boot-percent">{Math.round(bootProgress)}%</span>
                </div>
                <p className="boot-stage">{bootStageText}</p>
                <div className="boot-bar">
                  <div className="boot-bar-fill" style={{ width: `${bootProgress}%` }} />
                </div>
              </div>
            )}

            {sessionStatus === 'active' && (
              <div className="vm-live-container">
                <VmLiveScreen
                  socket={socketRef.current}
                  activeSerial={activeSerial}
                  displayMode={displayMode}
                  streamQuality={streamQuality}
                  streamDims={streamDims}
                  setStreamDims={setStreamDims}
                  videoRef={videoRef}
                  simCanvasRef={simCanvasRef}
                  localStreamRef={localStreamRef}
                  hasPeerStream={hasPeerStream}
                  fpsMode={fpsMode}
                  editingKeymap={editingKeymap}
                  aimSensitivity={aimSensitivity}
                  onDirectTouch={handleDirectTouch}
                  onAimDelta={handleAimDelta}
                  onFpsMouseAction={handleFpsMouseAction}
                  onFpsMeasured={setFps}
                  onPointerLockChange={setIsPointerLocked}
                  onStreamError={(msg) => addLog(msg, 'error')}
                >
                  {showKeymapOverlay && (
                    <div className={`pc-keymap-layer ${editingKeymap ? 'is-editing' : ''}`}>
                      <div
                        className={`virtual-joystick-ring ${joystickVec.dx !== 0 || joystickVec.dy !== 0 ? 'is-moving' : ''}`}
                        style={{
                          left: `${selectedGame.joystick?.x || 12.4}%`,
                          top: `${selectedGame.joystick?.y || 82.0}%`,
                        }}
                      >
                        <span className="joy-key joy-w">W</span>
                        <span className="joy-key joy-a">A</span>
                        <span className="joy-key joy-s">S</span>
                        <span className="joy-key joy-d">D</span>
                        <div
                          className={`virtual-joystick-puck ${joystickVec.sprinting ? 'sprinting' : ''}`}
                          style={{
                            transform: `translate(${joystickVec.dx * 22}px, ${joystickVec.dy * 22}px)`,
                          }}
                        />
                        <small className="joy-sprint-hint">Shift = Sprint</small>
                      </div>

                      {keymap.map((ctrl) => {
                        const isPressed =
                          activeKeys[ctrl.key] ||
                          (ctrl.id === 'scope' && scopeActive) ||
                          (ctrl.id === 'peekL' && leanDir === -1) ||
                          (ctrl.id === 'peekR' && leanDir === 1) ||
                          (ctrl.id === 'crouch' && stance === 'CROUCH') ||
                          (ctrl.id === 'prone' && stance === 'PRONE') ||
                          (ctrl.id === 'wpn1' && activeSlot === 1) ||
                          (ctrl.id === 'wpn2' && activeSlot === 2);

                        return (
                          <button
                            key={ctrl.id}
                            type="button"
                            className={`keymap-node ${ctrl.type} ${isPressed ? 'is-pressed' : ''} ${rebindingId === ctrl.id ? 'is-rebinding' : ''}`}
                            style={{ left: `${ctrl.x}%`, top: `${ctrl.y}%` }}
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              if (editingKeymap) setDraggingId(ctrl.id);
                              else executeMappedControl(ctrl, true);
                            }}
                            onMouseUp={(e) => {
                              e.stopPropagation();
                              if (!editingKeymap && ctrl.holdable) executeMappedControl(ctrl, false);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (editingKeymap) setRebindingId(ctrl.id);
                            }}
                            title={`${ctrl.label} (${ctrl.displayKey})`}
                          >
                            <strong className="keymap-key">
                              {rebindingId === ctrl.id ? 'Key?' : ctrl.displayKey}
                            </strong>
                            <span className="keymap-label">{ctrl.label}</span>
                          </button>
                        );
                      })}

                      {touchRipples.map((r) => (
                        <span
                          key={r.id}
                          className="touch-ripple"
                          style={{ left: `${r.x}%`, top: `${r.y}%` }}
                        />
                      ))}
                    </div>
                  )}
                </VmLiveScreen>

                <div className="vm-hud-top">
                  <div className="vm-hud-pill">
                    <strong>{selectedGame.title}</strong>
                    <span>
                      {displayMode === 'adb-stream'
                        ? `${activeSerial} · ${streamDims.width}×${streamDims.height}`
                        : displayMode === 'webrtc-peer'
                          ? 'WEBRTC P2P'
                          : `SIMULATOR · ALIVE ${hudStats.alive}`}
                    </span>
                  </div>
                  <div className="vm-hud-metrics">
                    <span>MODE <strong>{fpsMode ? (isPointerLocked ? 'AIM LOCKED' : 'FPS READY') : 'CURSOR'}</strong></span>
                    <span>STANCE <strong>{stance}</strong></span>
                    <span>RTT <strong>{latency !== null ? `${latency}ms` : '—'}</strong></span>
                    <span>FPS <strong>{fps}</strong></span>
                    <span>TIME <strong>{formatTime(sessionTime)}</strong></span>
                  </div>
                </div>
              </div>
            )}

            {sessionStatus === 'ready' && (
              <>
                <p>
                  {vmProvider === 'bluestacks'
                    ? `BLUESTACKS AIR (${selectedInstance}) · ${bsInstances.find((i) => i.instanceName === selectedInstance)?.online ? 'CONNECTED' : 'AUTO-LAUNCH READY'}`
                    : vmProvider === 'nighthours-avd'
                      ? `NIGHTHOURS OWN VM (${selectedAvd}) · ARM64 GPU ACCELERATED`
                      : vmProvider === 'adb-remote'
                        ? `REMOTE ADB TARGET · ${remoteAddress}`
                        : vmProvider === 'webrtc-peer'
                          ? `WEBRTC P2P STREAM · ${webrtcRole.toUpperCase()}`
                          : '60 FPS BROWSER KEYMAP TRAINER'}
                </p>
                <i>{selectedGame.icon}</i>
                <h2>{selectedGame.title}</h2>
                <span>{selectedGame.controls}</span>
              </>
            )}
          </div>

          {/* Android Hardware Navigation Bar when VM is active */}
          {sessionStatus === 'active' && displayMode === 'adb-stream' && activeSerial && (
            <div className="vm-android-bar">
              <div className="vm-android-nav-btns">
                <button type="button" className="toolbar-pill" onClick={() => sendAndroidKey('KEYCODE_BACK')}>◀ Back</button>
                <button type="button" className="toolbar-pill" onClick={() => sendAndroidKey('KEYCODE_HOME')}>● Home</button>
                <button type="button" className="toolbar-pill" onClick={() => sendAndroidKey('KEYCODE_APP_SWITCH')}>▢ Recents</button>
                <button type="button" className="toolbar-pill" onClick={() => sendAndroidKey('KEYCODE_VOLUME_UP')}>🔊 Vol+</button>
                <button type="button" className="toolbar-pill" onClick={() => sendAndroidKey('KEYCODE_VOLUME_DOWN')}>🔉 Vol-</button>
                <a
                  className="toolbar-pill"
                  href={`/api/sessions/vm/screenshot?serial=${encodeURIComponent(activeSerial)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  📷 Screenshot
                </a>
                <button
                  type="button"
                  className="toolbar-pill"
                  onClick={() => socketRef.current?.emit('vm-release-all', { serial: activeSerial })}
                >
                  ✋ Release Touches
                </button>
              </div>
              <form className="vm-text-form" onSubmit={handleSendTextToVm}>
                <input
                  type="text"
                  value={textInputVal}
                  onChange={(e) => setTextInputVal(e.target.value)}
                  placeholder="Type text into Android VM…"
                  maxLength={120}
                />
                <button type="submit" className="toolbar-pill">Send</button>
              </form>
            </div>
          )}

          {/* Live Host Telemetry Specs */}
          <div className="pc-specs keymap-spec-grid">
            <div><span>ACTIVE NODE</span><strong>{vmTelemetry.nodeId || 'STANDBY'}</strong></div>
            <div><span>HOST CPU</span><strong>{vmTelemetry.cores || 8} Cores ({vmTelemetry.cpuLoadPercent || 0}%)</strong></div>
            <div><span>HOST RAM</span><strong>{vmTelemetry.ramUsedGb || 0} / {vmTelemetry.ramTotalGb || 16} GB</strong></div>
            <div><span>ADB TARGET</span><strong>{activeSerial || 'Not Connected'}</strong></div>
            <div><span>STREAM LATENCY</span><strong>{latency !== null ? `${latency} ms RTT` : 'Ready'}</strong></div>
            <div><span>CONTROLS</span><strong>{fpsMode ? 'FPS Pointer Lock [F1]' : 'Direct Touch + Keys'}</strong></div>
          </div>

          <div className="console-controls">
            {sessionStatus === 'ready' && (
              <div className="active-controls">
                <button className="launch-button primary" type="button" onClick={() => launchVmSession(selectedGame)}>
                  🚀 Boot VM & Stream {selectedGame.title} →
                </button>
                <button className="outline-button" type="button" onClick={startWindowCaptureBroadcast}>
                  📡 Broadcast Window (WebRTC 60 FPS)
                </button>
              </div>
            )}
            {sessionStatus === 'connecting' && (
              <button className="launch-button secondary" type="button" onClick={endSession}>
                Cancel Launch ✕
              </button>
            )}
            {sessionStatus === 'active' && (
              <div className="active-controls">
                <button className="launch-button danger" type="button" onClick={endSession}>
                  Disconnect Stream
                </button>
                {activeSerial?.startsWith('emulator-') && (
                  <button className="outline-button" type="button" onClick={handleStopOwnVm}>
                    ⏻ Power Off NightHours VM
                  </button>
                )}
                <button className="outline-button" type="button" onClick={() => setFpsMode((v) => !v)}>
                  🎯 {fpsMode ? 'Exit FPS Aim [F1]' : 'Enter BGMI FPS Aim [F1]'}
                </button>
                <button className="outline-button" type="button" onClick={startWindowCaptureBroadcast}>
                  📡 Broadcast WebRTC Host
                </button>
                <button className="outline-button" type="button" onClick={toggleFullscreen}>
                  ⛶ Fullscreen
                </button>
              </div>
            )}
          </div>

          <div className="console-log">
            <div className="log-header">
              <span>NIGHT ARENA VM ORCHESTRATOR & STREAM LOG</span>
              <span className={`log-status ${connectionState}`}>
                {sessionStatus === 'active' ? `${displayMode.toUpperCase()} LIVE` : 'STANDBY'}
              </span>
            </div>
            <div className="log-entries">
              {logs.length === 0 && (
                <p className="log-empty">
                  Choose BlueStacks Air or NightHours Own ARM64 VM and click Boot & Stream to launch BGMI directly inside Night Arena.
                </p>
              )}
              {logs.map((log) => (
                <div key={log.id} className={`log-entry ${log.type}`}>
                  <span className="log-time">[{log.time}]</span>
                  <span className="log-message">{log.message}</span>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              <span>⚠</span>
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Docker Game Server Fleet & Session Booking Queue */}
      <SessionBookingPanel
        activeGameTitle={selectedGame.title}
        servers={servers}
        onRefreshServers={refreshVmInventory}
      />
    </section>
  );
}

export default NightArena;
