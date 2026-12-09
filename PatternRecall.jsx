import React, { useState, useEffect, useRef } from 'react';
import { useGameStats } from '../hooks/useGameStats';

const tiles = ['🌿', '🌻', '🍀', '🌊', '🍂', '🌙', '🌸', '⭐', '🦋'];
const TONE_FREQS = [261.6, 293.7, 329.6, 349.2, 392.0, 440.0, 493.9, 523.3, 587.3];

function randomSequence(length) {
  return Array.from({ length }, () => Math.floor(Math.random() * tiles.length));
}

function PatternRecall() {
  const { stats, updateStats } = useGameStats('pattern');
  const [sequence, setSequence] = useState(() => randomSequence(4));
  const [activeTile, setActiveTile] = useState(null);
  const [showing, setShowing] = useState(false);
  const [started, setStarted] = useState(false);
  const [playerSteps, setPlayerSteps] = useState([]);
  const [message, setMessage] = useState('Press “Show pattern” and watch carefully.');
  const [score, setScore] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const timeoutsRef = useRef([]);
  const audioCtxRef = useRef(null);

  const clearPatternTimeouts = () => {
    timeoutsRef.current.forEach((id) => clearTimeout(id));
    timeoutsRef.current = [];
  };

  useEffect(() => {
    return () => clearPatternTimeouts();
  }, []);

  const playChime = (index) => {
    if (!soundOn) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = TONE_FREQS[index % TONE_FREQS.length];
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch {
      // Ignore audio errors
    }
  };

  const showPattern = () => {
    if (showing) return;
    clearPatternTimeouts();
    setStarted(true);
    setShowing(true);
    setPlayerSteps([]);
    setMessage('Watch the glowing tiles…');

    sequence.forEach((tile, index) => {
      const t1 = window.setTimeout(() => {
        setActiveTile(tile);
        playChime(tile);
      }, index * 680 + 220);
      const t2 = window.setTimeout(() => setActiveTile(null), index * 680 + 600);
      timeoutsRef.current.push(t1, t2);
    });

    const finishId = window.setTimeout(() => {
      setShowing(false);
      setMessage('Now repeat the pattern by tapping the tiles.');
    }, sequence.length * 680 + 120);
    timeoutsRef.current.push(finishId);
  };

  const tapTile = (index) => {
    if (!started || showing || playerSteps.length === sequence.length) return;
    playChime(index);
    setActiveTile(index);
    window.setTimeout(() => setActiveTile(null), 180);

    const newSteps = [...playerSteps, index];
    setPlayerSteps(newSteps);
    const currentStep = newSteps.length - 1;
    if (index !== sequence[currentStep]) {
      setMessage('Almost! Press “Show pattern” to retry or “New pattern”.');
      setStarted(false);
      setPlayerSteps([]);
      return;
    }
    if (newSteps.length === sequence.length) {
      const nextScore = score + 1;
      const points = sequence.length * 25;
      setScore(nextScore);
      updateStats(points, nextScore, points);
      setMessage('Wonderful! You remembered every tile. Ready for the next round!');
      setStarted(false);
      setSequence(randomSequence(Math.min(8, 4 + nextScore)));
    } else {
      setMessage(`Great! ${sequence.length - newSteps.length} more to go.`);
    }
  };

  const newRound = () => {
    clearPatternTimeouts();
    setSequence(randomSequence(Math.min(8, 4 + score)));
    setActiveTile(null);
    setShowing(false);
    setStarted(false);
    setPlayerSteps([]);
    setMessage('A new pattern is ready. Press “Show pattern”.');
  };

  return (
    <section className="golden-page">
      <div className="golden-header">
        <div>
          <p className="eyebrow">GOLDEN HOURS · GAME 01</p>
          <h1>Pattern <span>Recall.</span></h1>
          <p>A calm exercise for memory and focus. Watch the glowing sequence and repeat it at your own pace.</p>
        </div>
        <div className="golden-score">
          <span>ROUNDS WON (BEST: {stats.bestStreak || 0})</span>
          <strong>{score}</strong>
        </div>
      </div>

      <div className="pattern-layout">
        <div className="pattern-game">
          <div className="pattern-top">
            <span>PATTERN LENGTH: {sequence.length}</span>
            <button
              type="button"
              className="toolbar-pill"
              style={{ padding: '4px 10px', fontSize: '.7rem' }}
              onClick={() => setSoundOn((s) => !s)}
            >
              {soundOn ? '🔊 Chimes On' : '🔇 Muted'}
            </button>
            <span>{showing ? 'WATCHING' : started ? 'YOUR TURN' : 'READY'}</span>
          </div>
          <div className="pattern-grid">
            {tiles.map((tile, index) => (
              <button
                key={tile}
                type="button"
                className={`pattern-tile ${activeTile === index ? 'glowing' : ''}`}
                onClick={() => tapTile(index)}
                aria-label={`Pattern tile ${index + 1}`}
              >
                {tile}
              </button>
            ))}
          </div>
          <p className="pattern-message" role="status">{message}</p>
          <div className="pattern-actions">
            <button className="show-pattern" type="button" onClick={showPattern}>
              {showing ? 'Showing pattern…' : 'Show pattern'}
            </button>
            <button className="new-round" type="button" onClick={newRound}>
              New pattern ↻
            </button>
          </div>
        </div>

        <aside className="golden-guide">
          <p className="eyebrow">A CALM MOMENT</p>
          <h2>How it works</h2>
          <ol>
            <li>Press <strong>Show pattern</strong>.</li>
            <li>Watch and listen to each glowing tile.</li>
            <li>Tap the same tiles in order.</li>
          </ol>
          <p>There is no timer. Each win smoothly expands your sequence up to 8 tiles.</p>
        </aside>
      </div>
    </section>
  );
}

export default PatternRecall;
