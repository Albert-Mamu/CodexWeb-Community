import React, { useEffect } from 'react'
import { getPublicSiteMediaUrl, getPublicSiteSettings } from '../../utils/cms'

const Introduction = () => {
  useEffect(() => {
    let isMounted = true
    const previousTitle = document.title
    const description = document.querySelector('meta[name="description"]')
    const previousDescription = description?.content
    const metaDescription = description || document.createElement('meta')
    if (!description) {
      metaDescription.name = 'description'
      document.head.appendChild(metaDescription)
    }
    const robots = document.querySelector('meta[name="robots"]')
    const previousRobots = robots?.content
    const metaRobots = robots || document.createElement('meta')
    if (!robots) {
      metaRobots.name = 'robots'
      document.head.appendChild(metaRobots)
    }
    const favicon = document.querySelector('link[rel="icon"]')
    const previousFaviconHref = favicon?.getAttribute('href')
    let metaFavicon = favicon
    let createdFavicon = false

    getPublicSiteSettings()
      .then(({ settings }) => {
        if (!isMounted) return
        document.title = settings.seoTitle || settings.siteName
        metaDescription.content = settings.seoDescription
        metaRobots.content = settings.allowSearchIndexing ? 'index,follow' : 'noindex,nofollow'
        if (settings.faviconMediaId) {
          if (!metaFavicon) {
            metaFavicon = document.createElement('link')
            metaFavicon.rel = 'icon'
            document.head.appendChild(metaFavicon)
            createdFavicon = true
          }
          metaFavicon.href = getPublicSiteMediaUrl(settings.faviconMediaId)
        }
      })
      .catch((error) => {
        console.error('Could not load site SEO settings:', error)
      })

    return () => {
      isMounted = false
      document.title = previousTitle
      if (previousDescription === undefined) metaDescription.remove()
      else metaDescription.content = previousDescription
      if (previousRobots === undefined) metaRobots.remove()
      else metaRobots.content = previousRobots
      if (metaFavicon) {
        if (createdFavicon) metaFavicon.remove()
        else if (previousFaviconHref === null) metaFavicon.removeAttribute('href')
        else metaFavicon.setAttribute('href', previousFaviconHref)
      }
    }
  }, [])

  return (
    <main>
      <iframe
        title="CodexWeb introduction"
        src="/introduction.html"
        style={{ width: '100%', height: '100dvh', border: 0, display: 'block' }}
      />
    </main>
  )
}

export default Introduction
