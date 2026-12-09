import React, { useEffect, useRef, useState } from 'react';

function VmLiveScreen({
  socket,
  activeSerial,
  displayMode, // 'adb-stream' | 'webrtc-peer' | 'sim'
  streamQuality,
  streamDims,
  setStreamDims,
  videoRef,
  simCanvasRef,
  localStreamRef,
  hasPeerStream,
  fpsMode,
  editingKeymap,
  aimSensitivity,
  onDirectTouch,
  onAimDelta,
  onFpsMouseAction,
  onFpsMeasured,
  onPointerLockChange,
  onStreamError,
  children,
}) {
  const stageRef = useRef(null);
  const streamCanvasRef = useRef(null);
  const decoderRef = useRef(null);
  const gotKeyFrameRef = useRef(false);
  const h264ReceivedRef = useRef(false);
  const fallbackTriggeredRef = useRef(false);
  const pointerDownRef = useRef(false);
  const lastMoveSentRef = useRef(0);
  const fpsCounterRef = useRef({ count: 0, lastAt: performance.now() });

  const [decoderStatus, setDecoderStatus] = useState('initializing'); // 'initializing' | 'h264' | 'mjpeg'
  const [isPointerLocked, setIsPointerLocked] = useState(false);

  const countFrame = () => {
    fpsCounterRef.current.count += 1;
    const now = performance.now();
    if (now - fpsCounterRef.current.lastAt >= 1000) {
      onFpsMeasured?.(fpsCounterRef.current.count);
      fpsCounterRef.current.count = 0;
      fpsCounterRef.current.lastAt = now;
    }
  };

  const drawFrameToCanvas = (drawable, w, h) => {
    const canvas = streamCanvasRef.current;
    if (!canvas) return;
    if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
      setStreamDims({ width: w, height: h });
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(drawable, 0, 0, canvas.width, canvas.height);
      countFrame();
    }
  };

  // Attach WebRTC / getDisplayMedia MediaStream when active
  useEffect(() => {
    if (videoRef.current && localStreamRef.current) {
      videoRef.current.srcObject = localStreamRef.current;
    }
  }, [displayMode, hasPeerStream, localStreamRef, videoRef]);

  // Pointer Lock tracking for BGMI FPS Combat Mode
  useEffect(() => {
    const handleLockChange = () => {
      const target = displayMode === 'adb-stream' ? streamCanvasRef.current : stageRef.current;
      const locked = Boolean(document.pointerLockElement && (document.pointerLockElement === target || document.pointerLockElement === stageRef.current));
      setIsPointerLocked(locked);
      onPointerLockChange?.(locked);
    };
    document.addEventListener('pointerlockchange', handleLockChange);
    return () => document.removeEventListener('pointerlockchange', handleLockChange);
  }, [displayMode, onPointerLockChange]);

  // Automatically request / exit pointer lock when fpsMode toggles
  useEffect(() => {
    if (displayMode !== 'adb-stream') return;
    if (!fpsMode && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }, [fpsMode, displayMode]);

  // Setup WebCodecs VideoDecoder + JPEG fallback for live ADB H.264 stream
  useEffect(() => {
    if (displayMode !== 'adb-stream' || !socket || !activeSerial) return undefined;

    gotKeyFrameRef.current = false;
    h264ReceivedRef.current = false;
    fallbackTriggeredRef.current = false;

    const supportsWebCodecs = typeof window.VideoDecoder === 'function' && typeof window.EncodedVideoChunk === 'function';
    const initialMode = supportsWebCodecs ? 'h264' : 'mjpeg';
    setDecoderStatus(supportsWebCodecs ? 'h264' : 'mjpeg');

    const switchToMjpeg = () => {
      if (fallbackTriggeredRef.current) return;
      fallbackTriggeredRef.current = true;
      setDecoderStatus('mjpeg');
      socket.emit('vm-stream-mode', { serial: activeSerial, mode: 'mjpeg' });
    };

    const closeDecoder = () => {
      if (decoderRef.current) {
        try {
          if (decoderRef.current.state !== 'closed') decoderRef.current.close();
        } catch {
          // Ignore
        }
        decoderRef.current = null;
      }
    };

    const createDecoder = () => {
      closeDecoder();
      if (!supportsWebCodecs) return null;
      try {
        const decoder = new window.VideoDecoder({
          output: (frame) => {
            drawFrameToCanvas(frame, frame.displayWidth, frame.displayHeight);
            frame.close();
          },
          error: () => {
            closeDecoder();
            switchToMjpeg();
          },
        });
        decoder.configure({
          codec: 'avc1.42c02a',
          optimizeForLatency: true,
          hardwareAcceleration: 'prefer-hardware',
        });
        decoderRef.current = decoder;
        return decoder;
      } catch {
        switchToMjpeg();
        return null;
      }
    };

    if (supportsWebCodecs) {
      createDecoder();
    }

    const onMeta = (meta) => {
      if (meta?.width && meta?.height) {
        setStreamDims({ width: meta.width, height: meta.height });
        gotKeyFrameRef.current = false;
      }
    };

    const onH264Unit = (payload) => {
      if (!payload?.data) return;
      h264ReceivedRef.current = true;

      if (!decoderRef.current || decoderRef.current.state === 'closed') {
        if (!fallbackTriggeredRef.current && supportsWebCodecs) {
          createDecoder();
        }
      }
      const decoder = decoderRef.current;
      if (!decoder || decoder.state !== 'configured') return;

      if (!gotKeyFrameRef.current && !payload.isKey) return;
      if (payload.isKey) gotKeyFrameRef.current = true;

      try {
        const bytes = payload.data instanceof Uint8Array ? payload.data : new Uint8Array(payload.data);
        const chunk = new window.EncodedVideoChunk({
          type: payload.isKey ? 'key' : 'delta',
          timestamp: Math.round(performance.now() * 1000),
          data: bytes,
        });
        decoder.decode(chunk);
      } catch {
        gotKeyFrameRef.current = false;
        switchToMjpeg();
      }
    };

    const onJpegFrame = async (payload) => {
      if (!payload?.data) return;
      try {
        const bytes = payload.data instanceof Uint8Array ? payload.data : new Uint8Array(payload.data);
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        const bitmap = await createImageBitmap(blob);
        drawFrameToCanvas(bitmap, payload.width || bitmap.width, payload.height || bitmap.height);
        bitmap.close?.();
      } catch {
        // Ignore single corrupt frame
      }
    };

    const onStreamError = ({ error }) => {
      if (error) onStreamError?.(error);
    };

    socket.on('vm-stream-meta', onMeta);
    socket.on('vm-h264-unit', onH264Unit);
    socket.on('vm-jpeg-frame', onJpegFrame);
    socket.on('vm-stream-error', onStreamError);

    socket.emit('vm-stream-start', {
      serial: activeSerial,
      mode: initialMode,
      quality: streamQuality,
    });

    // If H.264 produces no frames within 2.5s (or browser codec stalls), enable MJPEG alongside snapshots
    const watchdog = window.setTimeout(() => {
      if (!h264ReceivedRef.current) {
        switchToMjpeg();
      }
    }, 2500);

    return () => {
      window.clearTimeout(watchdog);
      socket.off('vm-stream-meta', onMeta);
      socket.off('vm-h264-unit', onH264Unit);
      socket.off('vm-jpeg-frame', onJpegFrame);
      socket.off('vm-stream-error', onStreamError);
      socket.emit('vm-stream-stop');
      closeDecoder();
    };
  }, [displayMode, socket, activeSerial, streamQuality]);

  const getNormalizedCoords = (e) => {
    const target = displayMode === 'adb-stream' ? streamCanvasRef.current : stageRef.current;
    if (!target) return { nx: 0.5, ny: 0.5 };
    const rect = target.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny };
  };

  const handlePointerDown = (e) => {
    if (editingKeymap) return;
    if (displayMode === 'sim') {
      const { nx, ny } = getNormalizedCoords(e);
      onDirectTouch?.('sim-down', nx, ny, e.button);
      return;
    }

    if (fpsMode) {
      if (!document.pointerLockElement && streamCanvasRef.current?.requestPointerLock) {
        streamCanvasRef.current.requestPointerLock();
      }
      onFpsMouseAction?.(e.button, true);
      return;
    }

    if (e.button === 0) {
      pointerDownRef.current = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const { nx, ny } = getNormalizedCoords(e);
      onDirectTouch?.('down', nx, ny, e.button);
    } else if (e.button === 2) {
      onFpsMouseAction?.(2, true);
    }
  };

  const handlePointerMove = (e) => {
    if (editingKeymap) return;

    if (displayMode === 'sim') {
      const { nx, ny } = getNormalizedCoords(e);
      onDirectTouch?.('sim-move', nx, ny);
      return;
    }

    if (fpsMode && isPointerLocked) {
      const sens = (aimSensitivity || 1) * 0.0011;
      const dx = (e.movementX || 0) * sens;
      const dy = (e.movementY || 0) * sens;
      if (dx !== 0 || dy !== 0) {
        onAimDelta?.(dx, dy);
      }
      return;
    }

    if (!pointerDownRef.current) return;
    const now = performance.now();
    if (now - lastMoveSentRef.current < 16) return;
    lastMoveSentRef.current = now;
    const { nx, ny } = getNormalizedCoords(e);
    onDirectTouch?.('move', nx, ny);
  };

  const handlePointerUp = (e) => {
    if (displayMode === 'sim') {
      onDirectTouch?.('sim-up', 0, 0, e.button);
      return;
    }

    if (fpsMode) {
      onFpsMouseAction?.(e.button, false);
      return;
    }

    if (pointerDownRef.current && e.button === 0) {
      pointerDownRef.current = false;
      const { nx, ny } = getNormalizedCoords(e);
      onDirectTouch?.('up', nx, ny, e.button);
    }
  };

  return (
    <div
      ref={stageRef}
      className={`vm-stage ${displayMode === 'adb-stream' ? 'is-adb-stage' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {displayMode === 'adb-stream' && (
        <div
          className="vm-aspect-box"
          style={{ aspectRatio: `${streamDims.width} / ${streamDims.height}` }}
        >
          <canvas
            ref={streamCanvasRef}
            width={streamDims.width}
            height={streamDims.height}
            className={`vm-stream-canvas ${fpsMode ? 'fps-cursor' : 'touch-cursor'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
          {children}
          <div className="vm-decoder-chip">
            <span>{decoderStatus === 'h264' ? 'H.264 HW' : 'MJPEG STREAM'}</span>
            <span>{streamDims.width}×{streamDims.height}</span>
            {fpsMode && (
              <span className={isPointerLocked ? 'locked' : 'unlocked'}>
                {isPointerLocked ? '🎯 AIM LOCKED (ESC TO RELEASE)' : 'CLICK VIDEO TO LOCK AIM'}
              </span>
            )}
          </div>
        </div>
      )}

      {displayMode === 'webrtc-peer' && (
        <div className="vm-aspect-box is-wide">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="stream-video"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          />
          {!hasPeerStream && (
            <div className="stream-connecting">
              <div className="spinner" />
              <p>Waiting for WebRTC Host stream…</p>
              <span className="connecting-detail">Click "Broadcast Window / Host" or connect a peer host in the same room.</span>
            </div>
          )}
          {children}
        </div>
      )}

      {displayMode === 'sim' && (
        <div className="vm-aspect-box is-wide">
          <canvas
            ref={simCanvasRef}
            width={800}
            height={430}
            className="vm-interactive-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          />
          {children}
        </div>
      )}
    </div>
  );
}

export default VmLiveScreen;
