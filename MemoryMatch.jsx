import { useState, useEffect, useRef } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useGameStats } from '../hooks/useGameStats';

const ALL_SYMBOLS = ['🌙', '🎮', '⭐', '🚀', '🧩', '⚡', '🔮', '🏆'];

const learningGames = [
  { title: 'Memory Match', to: '/learning', icon: '🧠', end: true },
  { title: 'Type Sprint', to: '/learning/typesprint', icon: '⌨️' },
  { title: 'Math Quest', to: '/learning/mathquest', icon: '🧮' },
];

function createDeck(pairCount) {
  const chosen = ALL_SYMBOLS.slice(0, pairCount);
  return [...chosen, ...chosen]
    .map((symbol, index) => ({ id: `${symbol}-${index}`, symbol, revealed: false }))
    .sort(() => Math.random() - 0.5);
}

function MemoryMatch() {
  const { stats, updateStats } = useGameStats('memory');
  const [pairCount, setPairCount] = useState(6);
  const [cards, setCards] = useState(() => createDeck(6));
  const [firstCard, setFirstCard] = useState(null);
  const [moves, setMoves] = useState(0);
  const [matches, setMatches] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [started, setStarted] = useState(false);
  const [locked, setLocked] = useState(false);
  const [hasWon, setHasWon] = useState(false);
  const [winData, setWinData] = useState(null);
  const flipTimerRef = useRef(null);
  const clockRef = useRef(null);

  useEffect(() => {
    return () => {
      if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
      if (clockRef.current) clearInterval(clockRef.current);
    };
  }, []);

  useEffect(() => {
    if (!started || hasWon) return undefined;
    clockRef.current = window.setInterval(() => setElapsed((t) => t + 1), 1000);
    return () => clearInterval(clockRef.current);
  }, [started, hasWon]);

  const restartGame = (nextPairs = pairCount) => {
    if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
    if (clockRef.current) clearInterval(clockRef.current);
    setPairCount(nextPairs);
    setCards(createDeck(nextPairs));
    setFirstCard(null);
    setMoves(0);
    setMatches(0);
    setElapsed(0);
    setStarted(false);
    setLocked(false);
    setHasWon(false);
    setWinData(null);
  };

  const revealCard = (selectedCard) => {
    if (locked || selectedCard.revealed || selectedCard.id === firstCard?.id) return;
    if (!started) setStarted(true);

    setCards((currentCards) =>
      currentCards.map((card) => (card.id === selectedCard.id ? { ...card, revealed: true } : card))
    );

    if (!firstCard) {
      setFirstCard(selectedCard);
      return;
    }

    setMoves((currentMoves) => currentMoves + 1);
    setLocked(true);
    const isMatch = selectedCard.symbol === firstCard.symbol;

    flipTimerRef.current = window.setTimeout(
      () => {
        if (isMatch) {
          setMatches((currentMatches) => currentMatches + 1);
        } else {
          setCards((currentCards) =>
            currentCards.map((card) =>
              card.id === selectedCard.id || card.id === firstCard.id ? { ...card, revealed: false } : card
            )
          );
        }
        setFirstCard(null);
        setLocked(false);
      },
      isMatch ? 380 : 750
    );
  };

  useEffect(() => {
    if (matches === pairCount && !hasWon) {
      if (clockRef.current) clearInterval(clockRef.current);
      const par = pairCount * 2 + 2;
      const streak = Math.max(1, par - moves);
      const speedBonus = Math.max(0, 60 - elapsed) * 3;
      const score = streak * 50 + speedBonus + (pairCount === 8 ? 150 : 0);
      setHasWon(true);
      setWinData({ score, streak });
      updateStats(score, streak, score);
    }
  }, [matches, pairCount, hasWon, moves, elapsed, updateStats]);

  return (
    <section className="learning-page">
      <nav className="zone-subnav" aria-label="Learning Hours games">
        {learningGames.map((game) => (
          <NavLink key={game.to} to={game.to} end={game.end} className="zone-pill">
            <span>{game.icon}</span>
            <span>{game.title}</span>
          </NavLink>
        ))}
      </nav>

      <div className="game-intro">
        <div>
          <p className="eyebrow">LEARNING HOURS · GAME 01</p>
          <h1>Memory <span>Match.</span></h1>
          <p>Flip two cards at a time and find all matching pairs. Fewer moves and faster solves earn bonus points.</p>
        </div>
        <div className="game-stats" aria-label="Game score">
          <div><span>MOVES</span><strong>{moves}</strong></div>
          <div><span>PAIRS</span><strong>{matches}/{pairCount}</strong></div>
          <div><span>TIME</span><strong>{elapsed}s</strong></div>
          <div><span>BEST STREAK</span><strong>{stats.bestStreak || 0}</strong></div>
          <button className="restart-button" type="button" onClick={() => restartGame(pairCount)}>Restart ↻</button>
        </div>
      </div>

      <div className="typesprint-toolbar" style={{ marginBottom: '22px' }}>
        <div className="toolbar-group">
          <span className="toolbar-label">BOARD SIZE</span>
          <div className="toolbar-pills">
            <button
              type="button"
              className={`toolbar-pill ${pairCount === 6 ? 'active' : ''}`}
              onClick={() => restartGame(6)}
            >
              4×3 Classic (6 Pairs)
            </button>
            <button
              type="button"
              className={`toolbar-pill ${pairCount === 8 ? 'active' : ''}`}
              onClick={() => restartGame(8)}
            >
              4×4 Pro (8 Pairs · +150 Bonus)
            </button>
          </div>
        </div>
      </div>

      <div className="memory-layout">
        <div className="memory-board" aria-label="Memory Match board">
          {cards.map((card) => (
            <button
              className={`memory-card ${card.revealed ? 'is-revealed' : ''}`}
              key={card.id}
              type="button"
              onClick={() => revealCard(card)}
              aria-label={card.revealed ? `Revealed ${card.symbol}` : 'Hidden card'}
            >
              <span className="card-face card-back">✦</span>
              <span className="card-face card-front">{card.symbol}</span>
            </button>
          ))}
        </div>
        <aside className="how-to-play">
          <p className="eyebrow">HOW TO PLAY</p>
          <ol>
            <li>Choose any card to reveal it.</li>
            <li>Choose a second card to make a pair.</li>
            <li>Match all {pairCount} pairs as fast as you can.</li>
          </ol>
          <p className="tip">Tip: Switch to 4×4 Pro for extra points and a tougher memory workout.</p>
          <div className="other-games">
            <p className="eyebrow">MORE LEARNING GAMES</p>
            <div className="game-links">
              {learningGames.filter((g) => g.to !== '/learning').map((game) => (
                <Link key={game.title} to={game.to} className="game-link">
                  <span>{game.icon}</span>
                  {game.title}
                </Link>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {hasWon && (
        <div className="win-message" role="status">
          <span>✦</span>
          <div>
            <strong>You matched every pair!</strong>
            <p>Finished in {moves} moves ({elapsed}s). +{winData?.score} pts · Efficiency Streak: {winData?.streak}</p>
          </div>
          <button type="button" onClick={() => restartGame(pairCount)}>Play again</button>
        </div>
      )}
    </section>
  );
}

export default MemoryMatch;
