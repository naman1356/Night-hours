import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'

function Profile() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('night-hours-user')
    return saved ? JSON.parse(saved) : { name: '', avatar: '🌙', joined: new Date().toISOString() }
  })
  const [stats, setStats] = useState(() => {
    const saved = localStorage.getItem('night-hours-stats')
    return saved ? JSON.parse(saved) : {
      gamesPlayed: 0,
      totalScore: 0,
      bestStreaks: { memory: 0, typesprint: 0, math: 0, quiz: 0, pattern: 0 },
      badges: [],
    }
  })
  const [editing, setEditing] = useState(false)
  const [nameInput, setNameInput] = useState(user.name)

  useEffect(() => {
    localStorage.setItem('night-hours-user', JSON.stringify(user))
  }, [user])

  useEffect(() => {
    localStorage.setItem('night-hours-stats', JSON.stringify(stats))
  }, [stats])

  const saveName = () => {
    if (nameInput.trim()) {
      setUser({ ...user, name: nameInput.trim() })
      setEditing(false)
    }
  }

  const getAvatarOptions = () => ['🌙', '⭐', '🎮', '⚡', '🚀', '🧩', '🌟', '💫', '🎯', '🏆', '🧠', '👑']

  const checkBadges = () => {
    const newBadges = [...stats.badges]
    if (stats.gamesPlayed >= 10 && !newBadges.includes('veteran')) newBadges.push('veteran')
    if (stats.gamesPlayed >= 50 && !newBadges.includes('legend')) newBadges.push('legend')
    if (stats.totalScore >= 1000 && !newBadges.includes('scorer')) newBadges.push('scorer')
    if (stats.totalScore >= 5000 && !newBadges.includes('master')) newBadges.push('master')
    if (Object.values(stats.bestStreaks).some(s => s >= 10) && !newBadges.includes('streaker')) newBadges.push('streaker')
    if (Object.values(stats.bestStreaks).every(s => s > 0) && !newBadges.includes('completionist')) newBadges.push('completionist')
    if (newBadges.length !== stats.badges.length) {
      setStats({ ...stats, badges: newBadges })
    }
  }

  useEffect(() => {
    checkBadges()
  }, [stats])

  const badgeInfo = {
    veteran: { icon: '🎖️', name: 'Veteran', desc: 'Play 10 games' },
    legend: { icon: '🏅', name: 'Legend', desc: 'Play 50 games' },
    scorer: { icon: '💯', name: 'Scorer', desc: 'Reach 1,000 total score' },
    master: { icon: '🏆', name: 'Master', desc: 'Reach 5,000 total score' },
    streaker: { icon: '🔥', name: 'Streaker', desc: 'Get a 10+ streak in any game' },
    completionist: { icon: '✨', name: 'Completionist', desc: 'Play every game at least once' },
  }

  return (
    <section className="profile-page">
      <div className="profile-header">
        <div className="profile-avatar-section">
          <div className="avatar-display" onClick={() => setEditing(true)}>
            <span className="avatar-emoji">{user.avatar}</span>
            {editing && <span className="avatar-edit">✎</span>}
          </div>
          {editing && (
            <div className="avatar-picker">
              {getAvatarOptions().map((emoji) => (
                <button key={emoji} className={`avatar-option ${user.avatar === emoji ? 'selected' : ''}`} onClick={() => setUser({ ...user, avatar: emoji })}>{emoji}</button>
              ))}
            </div>
          )}
          <div className="profile-name-section">
            {editing ? (
              <div className="name-edit">
                <input type="text" value={nameInput} onChange={(e) => setNameInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveName()} autoFocus placeholder="Enter your name" />
                <button className="primary-button" onClick={saveName}>Save</button>
              </div>
            ) : (
              <h1>{user.name || 'Night Owl'}</h1>
            )}
            <p className="member-since">Member since {new Date(user.joined).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
          </div>
        </div>
        <div className="profile-stats">
          <div className="stat-card large">
            <span className="stat-label">GAMES PLAYED</span>
            <strong>{stats.gamesPlayed}</strong>
          </div>
          <div className="stat-card large">
            <span className="stat-label">TOTAL SCORE</span>
            <strong>{stats.totalScore.toLocaleString()}</strong>
          </div>
          <div className="stat-card large">
            <span className="stat-label">BADGES EARNED</span>
            <strong>{stats.badges.length}/6</strong>
          </div>
        </div>
      </div>

      <div className="profile-content">
        <div className="badges-section">
          <div className="section-header">
            <p className="eyebrow">ACHIEVEMENTS</p>
            <h2>Your Badges</h2>
          </div>
          <div className="badges-grid">
            {Object.entries(badgeInfo).map(([key, badge]) => (
              <div key={key} className={`badge-card ${stats.badges.includes(key) ? 'earned' : 'locked'}`}>
                <span className="badge-icon">{badge.icon}</span>
                <div className="badge-info">
                  <strong>{badge.name}</strong>
                  <small>{badge.desc}</small>
                </div>
                {stats.badges.includes(key) && <span className="badge-check">✓</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="streaks-section">
          <div className="section-header">
            <p className="eyebrow">BEST STREAKS</p>
            <h2>Personal Records</h2>
          </div>
          <div className="streaks-grid">
            {[
              { key: 'memory', label: 'Memory Match', icon: '🧠', color: 'violet' },
              { key: 'typesprint', label: 'Type Sprint', icon: '⌨️', color: 'blue' },
              { key: 'math', label: 'Math Quest', icon: '🧮', color: 'pink' },
              { key: 'quiz', label: 'Quiz Rush', icon: '⚡', color: 'blue' },
              { key: 'pattern', label: 'Pattern Recall', icon: '◫', color: 'pink' },
            ].map((game) => (
              <div key={game.key} className={`streak-card ${game.color}`}>
                <div className="streak-header">
                  <span className="streak-icon">{game.icon}</span>
                  <span>{game.label}</span>
                </div>
                <div className="streak-value">
                  <strong>{stats.bestStreaks[game.key] || 0}</strong>
                  <span>best</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="recent-games">
          <div className="section-header">
            <p className="eyebrow">ACTIVITY</p>
            <h2>Recent Games</h2>
          </div>
          <div className="recent-list">
            <p className="empty-state">Your game history will appear here after you play.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

export default Profile