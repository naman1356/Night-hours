import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { statsApi } from '../services/api';

const GAME_TABS = [
  { key: 'arena', label: 'Night Arena (VM)', icon: '◉', to: '/arena' },
  { key: 'memory', label: 'Memory Match', icon: '🧠', to: '/learning' },
  { key: 'typesprint', label: 'Type Sprint', icon: '⌨️', to: '/learning/typesprint' },
  { key: 'math', label: 'Math Quest', icon: '🧮', to: '/learning/mathquest' },
  { key: 'quiz', label: 'Quiz Rush & Battle', icon: '⚡', to: '/rising' },
  { key: 'pattern', label: 'Pattern Recall', icon: '◫', to: '/golden' },
];

function Leaderboards() {
  const { user } = useAuth();
  const [selectedKey, setSelectedKey] = useState('memory');
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    statsApi
      .getLeaderboard(selectedKey, 15)
      .then((data) => {
        if (active) setEntries(data?.leaderboard || []);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load leaderboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedKey]);

  const activeTab = GAME_TABS.find((t) => t.key === selectedKey) || GAME_TABS[0];

  return (
    <section className="leaderboards-page">
      <div className="arena-page-heading" style={{ marginBottom: '30px' }}>
        <div>
          <p className="eyebrow">GLOBAL RANKINGS · SERVER-VERIFIED SCORES</p>
          <h1>Night Hours<br /><span>Leaderboards.</span></h1>
          <p>Live cumulative scores, best streaks, and ranked players synced directly from the Express backend.</p>
        </div>
        <Link to={activeTab.to} className="primary-button">
          Play {activeTab.label} →
        </Link>
      </div>

      <div className="zone-subnav" role="tablist" aria-label="Select game leaderboard">
        {GAME_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={selectedKey === tab.key}
            className={`zone-pill ${selectedKey === tab.key ? 'active' : ''}`}
            onClick={() => setSelectedKey(tab.key)}
          >
            <span>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="leaderboard-board">
        <div className="panel-title">
          <span>TOP PLAYERS · {activeTab.label.toUpperCase()}</span>
          <small>{entries.length} RANKED</small>
        </div>

        {loading && (
          <div className="auth-loading" style={{ minHeight: '220px' }}>
            <div className="spinner" />
            <p>Loading rankings…</p>
          </div>
        )}

        {!loading && error && <p className="empty-state">{error}</p>}

        {!loading && !error && entries.length === 0 && (
          <div className="empty-leaderboard">
            <p className="empty-state">No ranked scores recorded for {activeTab.label} yet.</p>
            <Link to={activeTab.to} className="outline-button" style={{ marginTop: '14px', display: 'inline-block' }}>
              Be the first on the board →
            </Link>
          </div>
        )}

        {!loading && !error && entries.length > 0 && (
          <div className="lb-table">
            {entries.map((row, idx) => {
              const isMe = user && row.userId === user.id;
              return (
                <div key={`${row.userId}-${idx}`} className={`lb-row ${isMe ? 'is-me' : ''} ${idx < 3 ? `rank-${idx + 1}` : ''}`}>
                  <span className="lb-rank">#{idx + 1}</span>
                  <div className="lb-player">
                    <span className="lb-avatar">{row.user?.avatar || '🌙'}</span>
                    <div>
                      <strong>{row.user?.name || `Player #${row.userId}`}{isMe ? ' (You)' : ''}</strong>
                      <small>{row.gamesPlayed || 1} games played</small>
                    </div>
                  </div>
                  <div className="lb-metrics">
                    <span className="lb-streak">🔥 {row.bestStreak || 0} streak</span>
                    <strong className="lb-score">{(row.totalScore || 0).toLocaleString()} pts</strong>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export default Leaderboards;
