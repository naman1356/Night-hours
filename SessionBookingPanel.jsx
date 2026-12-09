import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { sessionsApi } from '../services/api';

function SessionBookingPanel({ activeGameTitle, servers = [], onRefreshServers }) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('servers'); // 'servers' | 'queue'
  const [gameInput, setGameInput] = useState(activeGameTitle || 'BGMI (Battlegrounds Mobile India)');
  const [noteInput, setNoteInput] = useState('');
  const [myRequests, setMyRequests] = useState([]);
  const [adminRequests, setAdminRequests] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const isAdmin = user?.email === 'admin@night-hours.local';

  useEffect(() => {
    if (activeGameTitle) setGameInput(activeGameTitle);
  }, [activeGameTitle]);

  const loadRequests = async () => {
    if (!user) return;
    try {
      const mine = await sessionsApi.getMyRequests();
      setMyRequests(mine.requests || []);
      if (isAdmin) {
        const all = await sessionsApi.getAllRequests();
        setAdminRequests(all.requests || []);
      }
    } catch {
      // Ignore when offline
    }
  };

  useEffect(() => {
    if (activeTab === 'queue' && user) {
      loadRequests();
    }
  }, [activeTab, user, isAdmin]);

  const submitRequest = async (e) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await sessionsApi.requestSession(gameInput, user.name, user.email, noteInput);
      setNoteInput('');
      setFeedback({ type: 'success', text: 'Cloud VM session request submitted!' });
      await loadRequests();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminAction = async (id, status) => {
    try {
      await sessionsApi.updateRequestStatus(id, status);
      await loadRequests();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="arena-extra-panel">
      <div className="arena-extra-tabs">
        <button
          type="button"
          className={`toolbar-pill ${activeTab === 'servers' ? 'active' : ''}`}
          onClick={() => setActiveTab('servers')}
        >
          🐳 Docker Game Server Fleet ({servers.filter((s) => s.online).length}/{servers.length} Online)
        </button>
        <button
          type="button"
          className={`toolbar-pill ${activeTab === 'queue' ? 'active' : ''}`}
          onClick={() => setActiveTab('queue')}
        >
          📋 Cloud Rig Session Queue
        </button>
      </div>

      {activeTab === 'servers' && (
        <div className="fleet-panel">
          <div className="fleet-header">
            <div>
              <p className="eyebrow">DOCKER COMPOSE INFRASTRUCTURE</p>
              <h3>Multiplayer Servers & Observability Stack</h3>
            </div>
            <button type="button" className="toolbar-pill" onClick={onRefreshServers}>
              ↻ Probe Ports
            </button>
          </div>
          <div className="fleet-grid">
            {servers.map((srv) => (
              <div key={srv.id} className={`fleet-card ${srv.online ? 'is-online' : 'is-offline'}`}>
                <div className="fleet-card-top">
                  <strong>{srv.name}</strong>
                  <span className={`fleet-dot ${srv.online ? 'online' : 'offline'}`}>
                    {srv.online ? 'ONLINE' : 'STANDBY'}
                  </span>
                </div>
                <div className="fleet-card-meta">
                  <span>{srv.type}</span>
                  <code>:{srv.port}/{srv.proto}</code>
                </div>
              </div>
            ))}
          </div>
          <p className="vm-agent-hint" style={{ marginTop: '12px' }}>
            Start containerized servers anytime with <code>./start-game-servers.sh</code> or <code>docker compose up -d</code>.
          </p>
        </div>
      )}

      {activeTab === 'queue' && (
        <div className="queue-panel">
          {!user ? (
            <div className="queue-guest-note">
              <p>Sign in to reserve dedicated Cloud VM GPU time or inspect your booking history.</p>
              <Link to="/login" className="primary-button">Sign in to Request Session →</Link>
            </div>
          ) : (
            <div className="queue-grid">
              <form className="queue-form" onSubmit={submitRequest}>
                <p className="eyebrow">BOOK CLOUD RIG</p>
                <label>
                  <span>GAME / WORKLOAD</span>
                  <input
                    type="text"
                    value={gameInput}
                    onChange={(e) => setGameInput(e.target.value)}
                    required
                    maxLength={60}
                  />
                </label>
                <label>
                  <span>SESSION NOTES (REGION / FPS / MODS)</span>
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="e.g. BGMI Squad Scrims · 60 FPS Android VM"
                    maxLength={240}
                  />
                </label>
                <button type="submit" className="primary-button" disabled={submitting}>
                  {submitting ? 'Submitting…' : 'Request VM Slot →'}
                </button>
                {feedback && (
                  <p className={`queue-feedback ${feedback.type}`}>{feedback.text}</p>
                )}
              </form>

              <div className="queue-history">
                <p className="eyebrow">{isAdmin ? 'ADMIN APPROVAL QUEUE (ALL USERS)' : 'YOUR RECENT BOOKINGS'}</p>
                <div className="queue-list">
                  {(isAdmin ? adminRequests : myRequests).length === 0 ? (
                    <p className="empty-state">No session bookings yet.</p>
                  ) : (
                    (isAdmin ? adminRequests : myRequests).map((req) => (
                      <div key={req.id} className="queue-item">
                        <div>
                          <strong>{req.game}</strong>
                          <small>{req.playerName} · {req.id}</small>
                          {req.note && <p>{req.note}</p>}
                        </div>
                        <div className="queue-item-actions">
                          <span className={`status-pill ${req.status}`}>{req.status.toUpperCase()}</span>
                          {isAdmin && req.status === 'pending' && (
                            <div className="admin-btns">
                              <button type="button" onClick={() => handleAdminAction(req.id, 'approved')}>✓</button>
                              <button type="button" onClick={() => handleAdminAction(req.id, 'rejected')}>✕</button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default SessionBookingPanel;
