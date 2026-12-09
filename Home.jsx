import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sessionsApi } from '../services/api';

const zones = [
  { icon: '✦', title: 'Learning Hours', text: 'Playful games that build typing, math, and recall skills.', to: '/learning' },
  { icon: '⚡', title: 'Rising Hours', text: 'Rapid-fire trivia sprints and 2-player hotseat battles.', to: '/rising' },
  { icon: '◉', title: 'Night Arena', text: 'Live Android Cloud VM streaming for BGMI & mobile shooters.', to: '/arena' },
  { icon: '◌', title: 'Golden Hours', text: 'Calm, timer-free memory training for every age.', to: '/golden' },
];

const featuredGames = [
  { title: 'BGMI Cloud VM', category: 'Night Arena', icon: '✦', tone: 'blue', to: '/arena' },
  { title: 'Memory Match', category: 'Learning', icon: '🧠', tone: 'violet', to: '/learning' },
  { title: 'Type Sprint', category: 'Learning', icon: '⌨️', tone: 'blue', to: '/learning/typesprint' },
  { title: 'Math Quest', category: 'Learning', icon: '🧮', tone: 'pink', to: '/learning/mathquest' },
  { title: 'Quiz Battle', category: 'Rising', icon: '⚔️', tone: 'violet', to: '/rising/battle' },
  { title: 'Pattern Recall', category: 'Golden', icon: '◫', tone: 'pink', to: '/golden' },
];

function Home() {
  const [vmSummary, setVmSummary] = useState({
    online: false,
    nodeId: 'CHECKING VM...',
    cpu: '8 Cores',
    ram: '16 GB',
    statusLabel: 'PROBING HOST',
  });

  useEffect(() => {
    sessionsApi
      .getVmStatus()
      .then((data) => {
        const t = data?.telemetry || {};
        const isLive = Boolean(t.activeSerial || t.bluestacksRunning);
        setVmSummary({
          online: !data?.offline,
          nodeId: t.nodeId || 'NIGHTHOURS-HOST',
          cpu: `${t.cores || 8} Cores (${t.cpuLoadPercent || 0}%)`,
          ram: `${t.ramUsedGb || 0}/${t.ramTotalGb || 16} GB`,
          statusLabel: data?.offline
            ? 'BACKEND OFFLINE'
            : isLive
              ? `VM LIVE · ${t.activeSerial || '127.0.0.1:5555'}`
              : 'VM STANDBY · READY TO BOOT',
        });
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <section className="hero">
        <p className="eyebrow">A CROSS-GENERATIONAL CLOUD GAMING UNIVERSE</p>
        <h1>When the world rests,<br /><span>the game begins.</span></h1>
        <p className="hero-copy">
          Night Hours unites cognitive skill games, competitive quiz battles, calm memory training,
          and live Android Cloud VM streaming for BGMI in one full-stack platform.
        </p>
        <div className="hero-actions">
          <Link className="primary-button" to="/arena">Launch Night Arena</Link>
          <Link className="outline-button" to="/leaderboards">View Leaderboards</Link>
          <a className="text-link" href="#zones">Choose your zone ↓</a>
        </div>
        <div className="hero-orb" aria-hidden="true">☾</div>
      </section>

      <section className="zones" id="zones">
        <div className="section-heading">
          <p className="eyebrow">CHOOSE YOUR PLAYTIME</p>
          <h2>Every player has their hour.</h2>
        </div>
        <div className="zone-grid">
          {zones.map((zone) => (
            <Link className="zone-card" key={zone.title} to={zone.to}>
              <span className="zone-icon">{zone.icon}</span>
              <h3>{zone.title}</h3>
              <p>{zone.text}</p>
              <span className="card-link">Enter zone →</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="featured-section">
        <div className="section-heading section-heading-row">
          <div>
            <p className="eyebrow">PLAY SOMETHING NEW</p>
            <h2>Featured for tonight.</h2>
          </div>
          <Link className="text-link" to="/leaderboards">Global rankings →</Link>
        </div>
        <div className="game-grid">
          {featuredGames.map((game) => (
            <Link className={`game-card ${game.tone}`} key={game.title} to={game.to}>
              <div className="game-card-top">
                <span>{game.category}</span>
                <span className="game-icon">{game.icon}</span>
              </div>
              <div>
                <h3>{game.title}</h3>
                <p>Quick to learn. Fun to master.</p>
                <span className="play-button">Play now <span>→</span></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="arena-preview">
        <div className="arena-copy">
          <p className="eyebrow">NIGHT ARENA · LIVE CLOUD VM ENGINE</p>
          <h2>Your Android VM<br /><span>streams right here.</span></h2>
          <p>
            Boot BlueStacks Air or our custom ARM64 NightHours VM, stream real-time H.264 video into the browser,
            and play BGMI with 16-slot multi-touch mouse aim and calibrated PC keymapping.
          </p>
          <Link className="primary-button" to="/arena">Enter Night Arena</Link>
        </div>
        <div className="arena-console" aria-label="Night Arena virtual machine status">
          <div className="console-top">
            <span className="status-dot" />
            {vmSummary.statusLabel}
            <span>•••</span>
          </div>
          <div className="console-screen">
            <span className="screen-label">VM STREAM TARGET</span>
            <h3>BGMI & Arena VMs</h3>
            <p>Node: {vmSummary.nodeId} · H.264 + 16-Slot Touch Bridge</p>
          </div>
          <div className="console-specs">
            <div><span>HOST CPU</span><strong>{vmSummary.cpu}</strong></div>
            <div><span>MEMORY</span><strong>{vmSummary.ram}</strong></div>
            <div><span>RUNTIMES</span><strong>BlueStacks + AVD</strong></div>
          </div>
        </div>
      </section>

      <section className="stat-strip" aria-label="Night Hours platform highlights">
        <div><strong>4</strong><span>play zones</span></div>
        <div><strong>7</strong><span>interactive games + VM</span></div>
        <div><strong>60 FPS</strong><span>H.264 VM streaming</span></div>
      </section>
    </>
  );
}

export default Home;
