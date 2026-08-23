import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

function generateProblem(difficulty) {
  const ops = ['+', '-', '×']
  const op = ops[Math.floor(Math.random() * ops.slice(0, difficulty).length)]
  let a, b, answer

  switch (op) {
    case '+':
      a = Math.floor(Math.random() * (10 * difficulty)) + 1
      b = Math.floor(Math.random() * (10 * difficulty)) + 1
      answer = a + b
      break
    case '-':
      a = Math.floor(Math.random() * (10 * difficulty)) + 1
      b = Math.floor(Math.random() * (10 * difficulty)) + 1
      if (a < b) [a, b] = [b, a]
      answer = a - b
      break
    case '×':
      a = Math.floor(Math.random() * (3 * difficulty)) + 1
      b = Math.floor(Math.random() * (3 * difficulty)) + 1
      answer = a * b
      break
  }

  return { a, b, op, answer, text: `${a} ${op} ${b}` }
}

function updateStats(gameKey, score, streak) {
  const saved = localStorage.getItem('night-hours-stats')
  const stats = saved ? JSON.parse(saved) : {
    gamesPlayed: 0,
    totalScore: 0,
    bestStreaks: { memory: 0, typesprint: 0, math: 0, quiz: 0, pattern: 0 },
    badges: [],
  }
  stats.gamesPlayed += 1
  stats.totalScore += score
  if (streak > (stats.bestStreaks[gameKey] || 0)) {
    stats.bestStreaks[gameKey] = streak
  }
  localStorage.setItem('night-hours-stats', JSON.stringify(stats))
}

function MathQuest() {
  const [difficulty, setDifficulty] = useState(1)
  const [problems, setProblems] = useState(() => Array.from({ length: 10 }, () => generateProblem(1)))
  const [currentIndex, setCurrentIndex] = useState(0)
  const [userAnswer, setUserAnswer] = useState('')
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const [finished, setFinished] = useState(false)
  const [timeLeft, setTimeLeft] = useState(120)
  const [started, setStarted] = useState(false)
  const timerRef = useRef(null)

  const currentProblem = problems[currentIndex]

  useEffect(() => {
    if (started && !finished && timeLeft > 0) {
      timerRef.current = window.setInterval(() => {
        setTimeLeft((t) => {
          if (t <= 1) {
            clearInterval(timerRef.current)
            endGame()
            return 0
          }
          return t - 1
        })
      }, 1000)
    }
    return () => clearInterval(timerRef.current)
  }, [started, finished, timeLeft])

  const handleSubmit = () => {
    if (!started) setStarted(true)
    if (userAnswer === '') return

    const answer = parseInt(userAnswer, 10)
    const isCorrect = answer === currentProblem.answer

    if (isCorrect) {
      const points = 10 * difficulty + streak * 2
      setScore((s) => s + points)
      setStreak((s) => {
        const newStreak = s + 1
        setBestStreak((b) => Math.max(b, newStreak))
        return newStreak
      })
    } else {
      setStreak(0)
    }

    setUserAnswer('')
    if (currentIndex === problems.length - 1) {
      setProblems(Array.from({ length: 10 }, () => generateProblem(difficulty)))
      setCurrentIndex(0)
    } else {
      setCurrentIndex((i) => i + 1)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleSubmit()
  }

  const endGame = () => {
    setFinished(true)
    saveScore()
    updateStats('math', score, bestStreak)
  }

  const saveScore = () => {
    const scores = JSON.parse(localStorage.getItem('night-hours-mathquest') || '[]')
    scores.push({ score, streak: bestStreak, difficulty, date: new Date().toISOString() })
    scores.sort((a, b) => b.score - a.score)
    localStorage.setItem('night-hours-mathquest', JSON.stringify(scores.slice(0, 10)))
  }

  const restartGame = () => {
    setProblems(Array.from({ length: 10 }, () => generateProblem(difficulty)))
    setCurrentIndex(0)
    setUserAnswer('')
    setScore(0)
    setStreak(0)
    setBestStreak(0)
    setFinished(false)
    setTimeLeft(120)
    setStarted(false)
    clearInterval(timerRef.current)
  }

  const changeDifficulty = (newDifficulty) => {
    setDifficulty(newDifficulty)
    restartGame()
  }

  const highScores = JSON.parse(localStorage.getItem('night-hours-mathquest') || '[]')

  return (
    <section className="learning-page">
      <div className="game-intro">
        <div>
          <p className="eyebrow">LEARNING HOURS · GAME 03</p>
          <h1>Math <span>Quest.</span></h1>
          <p>Solve problems quickly. Build your streak and climb the ranks.</p>
        </div>
        <div className="game-stats" aria-label="Game stats">
          <div><span>TIME</span><strong>{timeLeft}s</strong></div>
          <div><span>SCORE</span><strong>{score}</strong></div>
          <div><span>STREAK</span><strong>{streak}</strong></div>
          <div><span>BEST</span><strong>{bestStreak}</strong></div>
          <button className="restart-button" type="button" onClick={restartGame}>Restart ↻</button>
        </div>
      </div>

      <div className="mathquest-layout">
        <div className="problem-display">
          <div className="difficulty-selector">
            <p className="eyebrow">DIFFICULTY</p>
            <div className="diff-buttons">
              {[1, 2, 3].map((d) => (
                <button
                  key={d}
                  className={`diff-btn ${difficulty === d ? 'active' : ''}`}
                  onClick={() => changeDifficulty(d)}
                  disabled={started}
                >
                  {['Easy', 'Medium', 'Hard'][d - 1]}
                </button>
              ))}
            </div>
          </div>

          <div className="problem-card">
            <div className="problem-expression">{currentProblem.text} =</div>
            <input
              type="number"
              className="answer-input"
              value={userAnswer}
              onChange={(e) => setUserAnswer(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
              placeholder="?"
              aria-label="Your answer"
            />
            <button className="submit-btn" onClick={handleSubmit} disabled={!started || finished}>
              {finished ? 'Game Over' : 'Submit →'}
            </button>
            <p className="streak-display" aria-live="polite">
              {streak > 0 && (
                <>
                  <span className="streak-fire">🔥</span> Streak: {streak}
                </>
              )}
            </p>
          </div>

          <div className="next-preview">
            <p className="eyebrow">UP NEXT</p>
            {problems.slice(currentIndex + 1, currentIndex + 4).map((p, i) => (
              <div key={i} className="preview-problem">{p.text}</div>
            ))}
          </div>
        </div>

        <aside className="mathquest-sidebar">
          <div className="stat-card">
            <span className="stat-label">HIGH SCORE</span>
            <strong>{highScores[0]?.score || '—'}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">BEST STREAK</span>
            <strong>{highScores[0]?.streak || '—'}</strong>
          </div>

          <div className="leaderboard-mini">
            <p className="eyebrow">TOP SCORES</p>
            <ol>
              {highScores.slice(0, 5).map((s, i) => (
                <li key={i}>
                  <span>#{i + 1}</span>
                  <span>{s.score} pts</span>
                  <span>Lv.{s.difficulty}</span>
                </li>
              ))}
              {highScores.length === 0 && <li className="empty">No scores yet</li>}
            </ol>
          </div>

          <div className="how-to-play">
            <p className="eyebrow">HOW TO PLAY</p>
            <ol>
              <li>Pick a difficulty level.</li>
              <li>Solve each problem and submit.</li>
              <li>Build streaks for bonus points.</li>
              <li>2 minutes to score as high as you can.</li>
            </ol>
          </div>
        </aside>
      </div>

      {finished && (
        <div className="win-message" role="status">
          <span>🧮</span>
          <div>
            <strong>Time's up!</strong>
            <p>Final score: {score} · Best streak: {bestStreak}</p>
          </div>
          <button type="button" onClick={restartGame}>Play again</button>
        </div>
      )}
    </section>
  )
}

export default MathQuest