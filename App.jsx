import React from 'react'
import { Route, Routes } from 'react-router-dom'
import Footer from './components/Footer'
import Navbar from './components/Navbar'
import MemoryMatch from './games/MemoryMatch'
import TypeSprint from './games/TypeSprint'
import MathQuest from './games/MathQuest'
import NightArena from './pages/NightArena'
import QuizRush from './games/QuizRush'
import QuizBattle from './games/QuizBattle'
import PatternRecall from './games/PatternRecall'
import Home from './pages/Home'
import Profile from './pages/Profile'
import PlaceholderPage from './pages/PlaceholderPage'

function App() {
  return (
    <div className="site-shell">
      <Navbar />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/learning" element={<MemoryMatch />} />
          <Route path="/learning/typesprint" element={<TypeSprint />} />
          <Route path="/learning/mathquest" element={<MathQuest />} />
          <Route path="/rising" element={<QuizRush />} />
          <Route path="/rising/battle" element={<QuizBattle />} />
          <Route path="/arena" element={<NightArena />} />
          <Route path="/golden" element={<PatternRecall />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<PlaceholderPage title="Page not found" />} />
        </Routes>
      </main>
      <Footer />
    </div>
  )
}

export default App
