import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { DEFAULT_SITE_SETTINGS, getPublicSiteMediaUrl, getPublicSiteSettings } from '../utils/cms'

const SiteBrandingContext = createContext(null)

export const SiteBrandingProvider = ({ children }) => {
  const [siteSettings, setSiteSettings] = useState(DEFAULT_SITE_SETTINGS)

  useEffect(() => {
    let isMounted = true
    getPublicSiteSettings()
      .then((result) => {
        if (isMounted) setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...result.settings })
      })
      .catch((error) => {
        console.error('Unable to load site branding.', error)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let favicon = document.querySelector('link[rel="icon"]')
    const createdFavicon = !favicon
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.appendChild(favicon)
    }
    const previousHref = favicon.getAttribute('href')
    favicon.href = siteSettings.faviconMediaId
      ? getPublicSiteMediaUrl(siteSettings.faviconMediaId)
      : '/codexweb.png'

    return () => {
      if (createdFavicon) favicon.remove()
      else if (previousHref === null) favicon.removeAttribute('href')
      else favicon.setAttribute('href', previousHref)
    }
  }, [siteSettings.faviconMediaId])

  const value = useMemo(
    () => ({ siteSettings, updateSiteSettings: setSiteSettings }),
    [siteSettings],
  )

  return <SiteBrandingContext.Provider value={value}>{children}</SiteBrandingContext.Provider>
}

export const useSiteBranding = () => {
  const context = useContext(SiteBrandingContext)
  if (!context) throw new Error('useSiteBranding must be used within a SiteBrandingProvider.')
  return context
}
