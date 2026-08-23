import React from 'react'
import { NavLink } from 'react-router-dom'

const navigation = [
  { label: 'Home', to: '/' },
  { label: 'Learning', to: '/learning' },
  { label: 'Rising', to: '/rising' },
  { label: 'Arena', to: '/arena' },
  { label: 'Golden', to: '/golden' },
  { label: 'Profile', to: '/profile' },
]

function Navbar() {
  return (
    <header className="navbar">
      <NavLink className="brand" to="/" aria-label="Night Hours home">
        <span className="brand-mark">☾</span>
        <span>NIGHT <strong>HOURS</strong></span>
      </NavLink>

      <nav aria-label="Main navigation">
        {navigation.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}>
            {item.label}
          </NavLink>
        ))}
      </nav>

      <button className="outline-button" type="button">Join the night</button>
    </header>
  )
}

export default Navbar
