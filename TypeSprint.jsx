import React, { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

const words = [
  'galaxy', 'nebula', 'asteroid', 'comet', 'planet', 'rocket', 'orbit', 'gravity',
  'universe', 'satellite', 'meteor', 'cosmos', 'lunar', 'solar', 'eclipse', 'horizon'
]

function getRandomWords(count) {
  const shuffled = [...words].sort(() => Math.random() - 0.5)
  return shuffled.slice(0, count)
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

function TypeSprint() {
  const [targetWords, setTargetWords] = useState(() => getRandomWords(10))
  const [currentWordIndex, setCurrentWordIndex] = useState(0)
  const [userInput, setUserInput] = useState('')
  const [started, setStarted] = useState(false)
  const [finished, setFinished] = useState(false)
  const [timeLeft, setTimeLeft] = useState(60)
  const [score, setScore] = useState(0)
  const [wpm, setWpm] = useState(0)
  const [accuracy, setAccuracy] = useState(100)
  const [errors, setErrors] = useState(0)
  const timerRef = useRef(null)
  const startTimeRef = useRef(null)
  const totalTypedRef = useRef(0)
  const correctTypedRef = useRef(0)

  const currentWord = targetWords[currentWordIndex]

  useEffect(() => {
    if (started && !finished && timeLeft > 0) {
      timerRef.current = window.setInterval(() => {
        setTimeLeft((t) => {
          if (t <= 1) {
            clearInterval(timerRef.current)
            finishGame()
            return 0
          }
          return t - 1
        })
      }, 1000)
      startTimeRef.current = Date.now()
    }
    return () => clearInterval(timerRef.current)
  }, [started, finished, timeLeft])

  const handleInputChange = (e) => {
    const value = e.target.value
    setUserInput(value)

    if (!started && value.length > 0) {
      setStarted(true)
    }

    if (value === currentWord) {
      const isCorrect = value === currentWord
      totalTypedRef.current += currentWord.length
      if (isCorrect) correctTypedRef.current += currentWord.length
      else setErrors((e) => e + 1)

      setScore((s) => s + (isCorrect ? currentWord.length : 0))

      if (currentWordIndex === targetWords.length - 1) {
        setTargetWords(getRandomWords(10))
        setCurrentWordIndex(0)
      } else {
        setCurrentWordIndex((i) => i + 1)
      }
      setUserInput('')
    }
  }

  const finishGame = () => {
    setFinished(true)
    const elapsedMinutes = (Date.now() - startTimeRef.current) / 60000
    const finalWpm = Math.round((correctTypedRef.current / 5) / elapsedMinutes) || 0
    const finalAccuracy = totalTypedRef.current > 0
      ? Math.round((correctTypedRef.current / totalTypedRef.current) * 100)
      : 100
    setWpm(finalWpm)
    setAccuracy(finalAccuracy)
    saveScore(finalWpm, finalAccuracy)
    updateStats('typesprint', score, finalWpm)
  }

  const saveScore = (wpm, acc) => {
    const scores = JSON.parse(localStorage.getItem('night-hours-typesprint') || '[]')
    scores.push({ wpm, accuracy: acc, date: new Date().toISOString() })
    scores.sort((a, b) => b.wpm - a.wpm)
    localStorage.setItem('night-hours-typesprint', JSON.stringify(scores.slice(0, 10)))
  }

  const restartGame = () => {
    setTargetWords(getRandomWords(10))
    setCurrentWordIndex(0)
    setUserInput('')
    setStarted(false)
    setFinished(false)
    setTimeLeft(60)
    setScore(0)
    setWpm(0)
    setAccuracy(100)
    setErrors(0)
    totalTypedRef.current = 0
    correctTypedRef.current = 0
    clearInterval(timerRef.current)
  }

  const getCharClasses = () => {
    const classes = []
    for (let i = 0; i < currentWord.length; i++) {
      if (i < userInput.length) {
        classes.push(userInput[i] === currentWord[i] ? 'correct' : 'wrong')
      } else if (i === userInput.length) {
        classes.push('current')
      } else {
        classes.push('pending')
      }
    }
    return classes
  }

  const highScores = JSON.parse(localStorage.getItem('night-hours-typesprint') || '[]')

  return (
    <section className="learning-page">
      <div className="game-intro">
        <div>
          <p className="eyebrow">LEARNING HOURS · GAME 02</p>
          <h1>Type <span>Sprint.</span></h1>
          <p>Type the words as fast as you can. 60 seconds to prove your speed.</p>
        </div>
        <div className="game-stats" aria-label="Game stats">
          <div><span>TIME</span><strong>{timeLeft}s</strong></div>
          <div><span>WPM</span><strong>{wpm || (started ? '—' : '0')}</strong></div>
          <div><span>ACCURACY</span><strong>{accuracy}%</strong></div>
          <div><span>SCORE</span><strong>{score}</strong></div>
          <button className="restart-button" type="button" onClick={restartGame}>Restart ↻</button>
        </div>
      </div>

      <div className="typesprint-layout">
        <div className="word-display">
          <p className="eyebrow">CURRENT WORD</p>
          <div className="word-chars" aria-label={`Type: ${currentWord}`}>
            {getCharClasses().map((cls, i) => (
              <span key={i} className={cls}>{currentWord[i]}</span>
            ))}
          </div>
          {started && !finished && (
            <input
              type="text"
              className="type-input"
              value={userInput}
              onChange={handleInputChange}
              autoFocus
              aria-label="Type here"
              placeholder="Start typing..."
            />
          )}
        </div>

        <aside className="typesprint-sidebar">
          <div className="stat-card">
            <span className="stat-label">BEST WPM</span>
            <strong>{highScores[0]?.wpm || '—'}</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">BEST ACCURACY</span>
            <strong>{highScores[0]?.accuracy || '—'}%</strong>
          </div>
          <div className="stat-card">
            <span className="stat-label">GAMES PLAYED</span>
            <strong>{highScores.length}</strong>
          </div>

          <div className="leaderboard-mini">
            <p className="eyebrow">TOP SCORES</p>
            <ol>
              {highScores.slice(0, 5).map((s, i) => (
                <li key={i}>
                  <span>#{i + 1}</span>
                  <span>{s.wpm} WPM</span>
                  <span>{s.accuracy}%</span>
                </li>
              ))}
              {highScores.length === 0 && <li className="empty">No scores yet</li>}
            </ol>
          </div>

          <div className="how-to-play">
            <p className="eyebrow">HOW TO PLAY</p>
            <ol>
              <li>Type the highlighted word.</li>
              <li>Press Space or Enter to submit.</li>
              <li>Get as many words as you can in 60s.</li>
            </ol>
          </div>
        </aside>
      </div>

      {finished && (
        <div className="win-message" role="status">
          <span>⚡</span>
          <div>
            <strong>Time's up!</strong>
            <p>{wpm} WPM · {accuracy}% accuracy · {score} points</p>
          </div>
          <button type="button" onClick={restartGame}>Play again</button>
        </div>
      )}
    </section>
  )
}

export default TypeSprint