import React, { useState, useEffect, useRef } from 'react'
import { io } from 'socket.io-client'

const games = [
  { title: 'Valorant', genre: 'Tactical shooter', icon: '◈', accent: 'purple', size: '28 GB', executable: 'VALORANT.exe' },
  { title: 'BGMI', genre: 'Battle royale', icon: '✦', accent: 'orange', size: '12 GB', executable: 'BGMI.exe' },
  { title: 'Resident Evil 4', genre: 'Survival horror', icon: '◉', accent: 'red', size: '65 GB', executable: 're4.exe' },
  { title: 'Cyberpunk 2077', genre: 'Open world RPG', icon: '◎', accent: 'cyan', size: '70 GB', executable: 'Cyberpunk2077.exe' },
  { title: 'Elden Ring', genre: 'Action RPG', icon: '✧', accent: 'gold', size: '60 GB', executable: 'eldenring.exe' },
  { title: 'Apex Legends', genre: 'Battle royale', icon: '◆', accent: 'red', size: '55 GB', executable: 'r5apex.exe' },
]

const SIGNALING_URL = import.meta.env.VITE_SIGNALING_URL || 'http://localhost:3001'

function NightArena() {
  const [selectedGame, setSelectedGame] = useState(games[0])
  const [sessionStatus, setSessionStatus] = useState('ready')
  const [bootProgress, setBootProgress] = useState(0)
  const [currentStage, setCurrentStage] = useState(0)
  const [logs, setLogs] = useState([])
  const [streamQuality, setStreamQuality] = useState('1080p60')
  const [latency, setLatency] = useState(12)
  const [fps, setFps] = useState(60)
  const [sessionTime, setSessionTime] = useState(0)
  const [viewerCount, setViewerCount] = useState(0)
  const [connectionState, setConnectionState] = useState('disconnected')
  const [error, setError] = useState(null)

  const videoRef = useRef(null)
  const socketRef = useRef(null)
  const pcRef = useRef(null)
  const timerRef = useRef(null)
  const bootTimerRef = useRef(null)
  const logRef = useRef(null)
  const statsIntervalRef = useRef(null)

  const addLog = (message, type = 'info') => {
    setLogs((prev) => [...prev.slice(-99), { id: Date.now(), message, type, time: new Date().toLocaleTimeString() }])
  }

  const initSignaling = () => {
    if (socketRef.current?.connected) return

    const socket = io(SIGNALING_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
    })

    socket.on('connect', () => {
      addLog('Connected to signaling server', 'success')
      setConnectionState('connecting')
      socket.emit('join-room', { roomId: `game-${selectedGame.title.toLowerCase().replace(/\s+/g, '-')}`, role: 'viewer' })
    })

    socket.on('disconnect', () => {
      addLog('Disconnected from signaling server', 'warning')
      setConnectionState('disconnected')
    })

    socket.on('connect_error', (err) => {
      addLog(`Connection error: ${err.message}`, 'error')
      setError('Failed to connect to signaling server. Is it running?')
      setConnectionState('error')
    })

    socket.on('room-joined', ({ isHost, viewerCount: count }) => {
      addLog(`Joined room as viewer (${count} total)`, 'system')
      setViewerCount(count)
      setConnectionState('connected')
    })

    socket.on('offer', async ({ offer }) => {
      addLog('Received offer from host', 'stage')
      await handleOffer(offer)
    })

    socket.on('answer', async ({ answer }) => {
      addLog('Received answer from viewer', 'stage')
      if (pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(answer))
      }
    })

    socket.on('candidate', async ({ candidate }) => {
      if (pcRef.current && candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate))
        } catch (e) {
          console.warn('ICE candidate error:', e)
        }
      }
    })

    socket.on('host-disconnected', () => {
      addLog('Host disconnected - stream ended', 'warning')
      cleanupWebRTC()
      setSessionStatus('ready')
    })

    socket.on('viewer-count', ({ count }) => {
      setViewerCount(count)
    })

    socketRef.current = socket
  }

  const handleOffer = async (offer) => {
    try {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
        bundlePolicy: 'max-bundle',
      })

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current?.connected) {
          socketRef.current.emit('candidate', { 
            roomId: `game-${selectedGame.title.toLowerCase().replace(/\s+/g, '-')}`, 
            candidate: event.candidate.toJSON() 
          })
        }
      }

      pc.ontrack = (event) => {
        if (videoRef.current && event.streams[0]) {
          videoRef.current.srcObject = event.streams[0]
          addLog('Video stream received', 'success')
        }
      }

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState
        setConnectionState(state)
        addLog(`Connection state: ${state}`, state === 'connected' ? 'success' : state === 'failed' ? 'error' : 'info')
        
        if (state === 'connected') {
          startSessionTimer()
          startStatsCollection()
        } else if (state === 'failed' || state === 'disconnected') {
          stopSessionTimer()
          stopStatsCollection()
        }
      }

      await pc.setRemoteDescription(new RTCSessionDescription(offer))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)

      if (socketRef.current?.connected) {
        socketRef.current.emit('answer', { 
          roomId: `game-${selectedGame.title.toLowerCase().replace(/\s+/g, '-')}`, 
          answer: pc.localDescription 
        })
      }

      pcRef.current = pc
    } catch (e) {
      addLog(`WebRTC error: ${e.message}`, 'error')
      setError(`WebRTC error: ${e.message}`)
    }
  }

  const startSession = () => {
    if (sessionStatus !== 'ready') return

    setSessionStatus('connecting')
    setBootProgress(0)
    setCurrentStage(0)
    setLogs([])
    setError(null)
    addLog('Requesting cloud session...', 'system')
    addLog(`Game: ${selectedGame.title} (${selectedGame.size})`, 'system')

    // Simulate provisioning (in reality, this calls your fleet API)
    runBootSequence()

    // Connect to signaling after "provisioning"
    setTimeout(() => {
      initSignaling()
    }, 3000)
  }

  const runBootSequence = () => {
    const stages = [
      { label: 'Provisioning GPU instance', duration: 1500 },
      { label: 'Booting Windows 11 Pro', duration: 2000 },
      { label: 'Initializing RTX 4090 / NVENC', duration: 1200 },
      { label: 'Establishing network (Mumbai edge)', duration: 800 },
      { label: `Launching ${selectedGame.title}`, duration: 2500 },
      { label: 'Starting WebRTC encoder', duration: 800 },
    ]

    const runStage = (i) => {
      if (i >= stages.length) {
        setBootProgress(100)
        addLog('Instance ready - connecting to stream...', 'success')
        return
      }

      setCurrentStage(i)
      addLog(stages[i].label, 'stage')

      const start = (i / stages.length) * 100
      const end = ((i + 1) / stages.length) * 100
      let progress = start

      const animate = () => {
        progress += (end - start) / 30
        if (progress >= end) {
          setBootProgress(end)
          bootTimerRef.current = setTimeout(() => runStage(i + 1), 300)
        } else {
          setBootProgress(progress)
          bootTimerRef.current = requestAnimationFrame(animate)
        }
      }
      animate()
    }

    runStage(0)
  }

  const startSessionTimer = () => {
    setSessionTime(0)
    timerRef.current = setInterval(() => {
      setSessionTime((t) => t + 1)
      setLatency((l) => Math.max(8, Math.min(35, l + (Math.random() - 0.5) * 3)))
      setFps((f) => Math.max(50, Math.min(60, f + (Math.random() - 0.5) * 1.5)))
    }, 1000)
  }

  const stopSessionTimer = () => {
    clearInterval(timerRef.current)
  }

  const startStatsCollection = () => {
    statsIntervalRef.current = setInterval(async () => {
      if (pcRef.current && pcRef.current.connectionState === 'connected') {
        const stats = await pcRef.current.getStats()
        let totalBitrate = 0
        let packetsLost = 0
        let packetsReceived = 0
        
        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.mediaType === 'video') {
            totalBitrate += report.bytesReceived * 8 / 1000 // kbps
            packetsLost += report.packetsLost || 0
            packetsReceived += report.packetsReceived || 0
          }
        })
        
        // Could update UI with bitrate, packet loss, etc.
      }
    }, 2000)
  }

  const stopStatsCollection = () => {
    clearInterval(statsIntervalRef.current)
  }

  const endSession = () => {
    cleanupWebRTC()
    stopSessionTimer()
    stopStatsCollection()
    setSessionStatus('ready')
    setBootProgress(0)
    setCurrentStage(0)
    setLogs([])
    setSessionTime(0)
    setConnectionState('disconnected')
    addLog('Session terminated by user', 'warning')
  }

  const cleanupWebRTC = () => {
    if (pcRef.current) {
      pcRef.current.close()
      pcRef.current = null
    }
    if (socketRef.current) {
      socketRef.current.disconnect()
      socketRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }

  const formatTime = (seconds) => {
    const h = Math.floor(seconds / 3600).toString().padStart(2, '0')
    const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0')
    const s = (seconds % 60).toString().padStart(2, '0')
    return `${h}:${m}:${s}`
  }

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [logs])

  useEffect(() => {
    return () => {
      cleanupWebRTC()
      stopSessionTimer()
      stopStatsCollection()
      clearTimeout(bootTimerRef.current)
    }
  }, [])

  return (
    <section className="arena-page">
      <div className="arena-page-heading">
        <div>
          <p className="eyebrow">NIGHT ARENA · CLOUD GAMING</p>
          <h1>Play beyond<br /><span>your machine.</span></h1>
          <p>Real WebRTC streaming from cloud GPU instances. Connect to Mumbai edge node.</p>
        </div>
        <div className={`session-badge ${sessionStatus} ${connectionState}`}>
          <span></span>
          {sessionStatus === 'ready' && 'SYSTEM READY'}
          {sessionStatus === 'connecting' && 'PROVISIONING...'}
          {sessionStatus === 'active' && connectionState === 'connected' && 'LIVE STREAMING'}
          {sessionStatus === 'active' && connectionState === 'connecting' && 'CONNECTING...'}
          {sessionStatus === 'active' && connectionState === 'failed' && 'STREAM FAILED'}
        </div>
      </div>

      <div className="arena-dashboard">
        <div className="game-library">
          <div className="panel-title"><span>GAME LIBRARY</span><small>{games.length} AVAILABLE</small></div>
          {games.map((game) => (
            <button
              key={game.title}
              type="button"
              className={`arena-game ${game.accent} ${selectedGame.title === game.title ? 'selected' : ''}`}
              onClick={() => { setSelectedGame(game); setSessionStatus('ready'); cleanupWebRTC() }}
              disabled={sessionStatus === 'connecting' || sessionStatus === 'active'}
            >
              <i>{game.icon}</i>
              <span>
                <strong>{game.title}</strong>
                <small>{game.genre} · {game.size}</small>
              </span>
              <b>›</b>
            </button>
          ))}
        </div>

        <div className="session-panel">
          <div className="panel-title">
            <span>CLOUD PC · MUMBAI-01</span>
            <small>
              {sessionStatus === 'active' && connectionState === 'connected' ? '● STREAMING LIVE' :
               sessionStatus === 'connecting' ? '● PROVISIONING' :
               sessionStatus === 'active' ? `● ${connectionState.toUpperCase()}` :
               '● ONLINE'}
            </small>
          </div>

          <div className={`game-display ${selectedGame.accent}`}>
            {sessionStatus === 'connecting' && (
              <div className="boot-overlay">
                <div className="boot-progress-ring" style={{ '--progress': `${bootProgress}%` }}>
                  <span className="boot-percent">{Math.round(bootProgress)}%</span>
                </div>
                <p className="boot-stage">{['Provisioning GPU', 'Booting Windows', 'Initializing GPU', 'Network Setup', 'Launching Game', 'Starting Encoder'][currentStage] || 'Initializing...'}</p>
                <div className="boot-bar">
                  <div className="boot-bar-fill" style={{ width: `${bootProgress}%` }}></div>
                </div>
                <div className="boot-stages">
                  {['Provisioning GPU instance', 'Booting Windows 11 Pro', 'Initializing RTX 4090 / NVENC', 'Establishing network (Mumbai edge)', `Launching ${selectedGame.title}`, 'Starting WebRTC encoder'].map((s, i) => (
                    <div key={s} className={`boot-step ${i < currentStage ? 'done' : i === currentStage ? 'active' : ''}`}>
                      <span className="step-dot"></span>
                      <span className="step-label">{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {sessionStatus === 'active' && (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="stream-video"
                  style={{ 
                    width: '100%', 
                    height: '100%', 
                    objectFit: 'contain',
                    background: '#080a14',
                    borderRadius: '8px',
                  }}
                />
                {connectionState !== 'connected' && (
                  <div className="stream-connecting">
                    <div className="spinner"></div>
                    <p>Establishing WebRTC connection...</p>
                    <p className="connecting-detail">Signaling: {connectionState}</p>
                  </div>
                )}
                <div className="stream-overlay">
                  <div className="overlay-top">
                    <span className="game-title">{selectedGame.title}</span>
                    <span className="session-time">{formatTime(sessionTime)}</span>
                  </div>
                  <div className="stream-stats">
                    <div><span>QUALITY</span><strong>{streamQuality}</strong></div>
                    <div><span>LATENCY</span><strong>{latency.toFixed(0)} ms</strong></div>
                    <div><span>FPS</span><strong>{fps.toFixed(0)}</strong></div>
                    <div><span>VIEWERS</span><strong>{viewerCount + 1}</strong></div>
                  </div>
                </div>
              </>
            )}

            {sessionStatus === 'ready' && (
              <>
                <p>NOW SELECTED</p>
                <i>{selectedGame.icon}</i>
                <h2>{selectedGame.title}</h2>
                <span>{selectedGame.genre}</span>
              </>
            )}
          </div>

          <div className="pc-specs">
            <div><span>GPU</span><strong>RTX 4090 (24 GB VRAM)</strong></div>
            <div><span>RAM</span><strong>64 GB DDR5</strong></div>
            <div><span>CPU</span><strong>Ryzen 9 7950X</strong></div>
            <div><span>STORAGE</span><strong>2 TB NVMe</strong></div>
            <div><span>ENCODE</span><strong>NVENC AV1 / H.264</strong></div>
            <div><span>NETWORK</span><strong>10 Gbps · Mumbai</strong></div>
          </div>

          <div className="console-controls">
            {sessionStatus === 'ready' && (
              <button className="launch-button primary" type="button" onClick={startSession}>
                Launch {selectedGame.title} →
              </button>
            )}
            {sessionStatus === 'connecting' && (
              <button className="launch-button secondary" type="button" disabled>
                Provisioning & Connecting...
              </button>
            )}
            {sessionStatus === 'active' && (
              <div className="active-controls">
                <button className="launch-button danger" type="button" onClick={endSession}>End Session</button>
                <select value={streamQuality} onChange={(e) => setStreamQuality(e.target.value)} className="quality-select">
                  <option value="4K60">4K 60 FPS (AV1)</option>
                  <option value="1080p60">1080p 60 FPS</option>
                  <option value="1080p30">1080p 30 FPS</option>
                  <option value="720p60">720p 60 FPS</option>
                </select>
              </div>
            )}
          </div>

          <div className="console-log" ref={logRef}>
            <div className="log-header">
              <span>CONSOLE</span>
              <span className={`log-status ${connectionState}`}>
                {sessionStatus === 'connecting' ? 'BOOTING' : 
                 sessionStatus === 'active' && connectionState === 'connected' ? 'LIVE' :
                 sessionStatus === 'active' ? connectionState.toUpperCase() : 'IDLE'}
              </span>
            </div>
            <div className="log-entries">
              {logs.length === 0 && <p className="log-empty">Select a game and click Launch to start cloud session</p>}
              {logs.map((log) => (
                <div key={log.id} className={`log-entry ${log.type}`}>
                  <span className="log-time">[{log.time}]</span>
                  <span className="log-message">{log.message}</span>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="error-banner">
              <span>⚠</span>
              <span>{error}</span>
              <button onClick={() => setError(null)}>×</button>
            </div>
          )}

          {sessionStatus === 'active' && connectionState === 'connected' && (
            <p className="session-note">Real WebRTC stream active. Requires signaling server + cloud GPU host running Sunshine/Moonlight or custom WebRTC encoder.</p>
          )}
        </div>
      </div>
    </section>
  )
}

export default NightArena