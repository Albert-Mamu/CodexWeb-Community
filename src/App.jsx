/**
 * App Component
 *
 * Root application component that sets up routing, theme management,
 * and lazy-loaded page components with suspense boundaries.
 *
 * Features:
 * - Client-side routing with BrowserRouter
 * - Theme detection from URL parameters and Redux state
 * - Lazy loading for all routes with loading spinner fallback
 * - Public routes (login, register, error pages)
 * - Protected routes wrapped in DefaultLayout
 *
 * @module App
 */

import React, { Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { useSelector } from 'react-redux'

import { CAlert, CSpinner, useColorModes } from '@coreui/react'
import './scss/style.scss'

// We use those styles to show code examples, you should remove them in your application.
import './scss/examples.scss'

// Containers
const DefaultLayout = React.lazy(() => import('./layout/DefaultLayout'))

// Pages
const Introduction = React.lazy(() => import('./views/introduction/Introduction'))
const PublicContent = React.lazy(() => import('./views/content/PublicContent'))
const Login = React.lazy(() => import('./views/authentication/login/Login'))
const Register = React.lazy(() => import('./views/authentication/register/Register'))
const CheckEmail = React.lazy(() => import('./views/authentication/check-email/CheckEmail'))
const ResetPassword = React.lazy(
  () => import('./views/authentication/reset-password/ResetPassword'),
)
const ChangePassword = React.lazy(
  () => import('./views/authentication/change-password/ChangePassword'),
)
const PasswordChanged = React.lazy(
  () => import('./views/authentication/password-changed/PasswordChanged'),
)
const GoogleCallback = React.lazy(
  () => import('./views/authentication/google-callback/GoogleCallback'),
)
const Page404 = React.lazy(() => import('./views/error-pages/page404/Page404'))
const Page500 = React.lazy(() => import('./views/error-pages/page500/Page500'))

/**
 * Main Application Component
 *
 * Manages application-wide concerns:
 * - Theme initialization and persistence
 * - Client-side routing configuration
 * - Lazy loading with suspense fallbacks
 * - Theme detection from URL query parameters
 *
 * Theme priority:
 * 1. URL parameter (?theme=dark)
 * 2. Redux stored theme
 * 3. Browser/system preference (auto)
 *
 * @component
 * @returns {React.ReactElement} Application root with routing
 *
 * @example
 * // Standard usage in index.js
 * import App from './App'
 * ReactDOM.render(<App />, document.getElementById('root'))
 */
const App = () => {
  const { isColorModeSet, setColorMode } = useColorModes('codexweb-theme')
  const storedTheme = useSelector((state) => state.theme)
  const [databaseError, setDatabaseError] = useState('')

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.href.split('?')[1])
    const theme = urlParams.get('theme') && urlParams.get('theme').match(/^[A-Za-z0-9\s]+/)[0]
    if (theme) {
      setColorMode(theme)
    }

    if (isColorModeSet()) {
      return
    }

    setColorMode(storedTheme)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let isMounted = true
    fetch('/api/health/db', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Database setup failed (HTTP ${response.status}).`)
        }
      })
      .catch((error) => {
        if (isMounted) setDatabaseError(error.message)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (window.location.href.endsWith('#')) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`,
      )
    }

    const preventPlaceholderHash = (event) => {
      if (!(event.target instanceof Element)) return
      if (event.target.closest('a[href="#"]')) event.preventDefault()
    }

    document.addEventListener('click', preventPlaceholderHash)
    return () => document.removeEventListener('click', preventPlaceholderHash)
  }, [])

  return (
    <BrowserRouter>
      {databaseError && (
        <CAlert color="danger" className="m-3">
          {databaseError} Check the database settings and permissions in the server&apos;s .env
          file.
        </CAlert>
      )}
      <Suspense
        fallback={
          <div className="pt-3 text-center">
            <CSpinner color="primary" variant="grow" />
          </div>
        }
      >
        <Routes>
          <Route exact path="/" name="Introduction" element={<Introduction />} />
          <Route path="/blog" name="Published Posts" element={<PublicContent type="post" />} />
          <Route path="/blog/:slug" name="Published Post" element={<PublicContent type="post" />} />
          <Route path="/pages" name="Published Pages" element={<PublicContent type="page" />} />
          <Route
            path="/pages/:slug"
            name="Published Page"
            element={<PublicContent type="page" />}
          />
          <Route exact path="/authentication/login" name="Login Page" element={<Login />} />
          <Route
            exact
            path="/authentication/register"
            name="Register Page"
            element={<Register />}
          />
          <Route
            exact
            path="/authentication/check-email"
            name="Check Email Page"
            element={<CheckEmail />}
          />
          <Route
            exact
            path="/authentication/google/callback"
            name="Google Authentication Callback"
            element={<GoogleCallback />}
          />
          <Route
            exact
            path="/authentication/reset-password"
            name="Reset Password Page"
            element={<ResetPassword />}
          />
          <Route
            exact
            path="/authentication/change-password"
            name="Change Password Page"
            element={<ChangePassword />}
          />
          <Route
            exact
            path="/authentication/password-changed"
            name="Password Changed Page"
            element={<PasswordChanged />}
          />
          <Route exact path="/error-pages/404" name="Page 404" element={<Page404 />} />
          <Route exact path="/error-pages/500" name="Page 500" element={<Page500 />} />
          <Route path="*" name="Home" element={<DefaultLayout />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
