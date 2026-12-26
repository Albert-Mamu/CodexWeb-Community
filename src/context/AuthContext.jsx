import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { getCurrentUser } from '../utils/auth'

const AuthContext = createContext(null)

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const refreshUser = useCallback(async () => {
    setIsLoading(true)
    setLoadError('')
    try {
      const result = await getCurrentUser()
      setUser(result.user)
      return result.user
    } catch (error) {
      setLoadError(error.message)
      return null
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    getCurrentUser()
      .then((result) => {
        if (isMounted) {
          setUser(result.user)
          setLoadError('')
        }
      })
      .catch((error) => {
        if (isMounted) setLoadError(error.message)
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  const value = useMemo(
    () => ({ user, setUser, isLoading, loadError, refreshUser }),
    [user, isLoading, loadError, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider.')
  return context
}
