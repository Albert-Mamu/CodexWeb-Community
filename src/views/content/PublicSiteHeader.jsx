import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getPublicSiteMediaUrl } from '../../utils/cms'

const sortPages = (pages) =>
  [...pages].sort((left, right) => left.title.localeCompare(right.title, 'id'))

const PublicSiteHeader = ({
  siteName = 'CodexWeb',
  tagline = '',
  logoMediaId = null,
  pages = [],
  error = '',
}) => {
  const [openParentId, setOpenParentId] = useState('')
  const menuRef = useRef(null)

  useEffect(() => {
    if (!openParentId) return undefined

    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpenParentId('')
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpenParentId('')
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [openParentId])

  const headerPages = pages.filter((page) => page.menuLocation !== 'footer')
  const publishedIds = new Set(headerPages.map((page) => String(page.id)))
  const topLevelPages = sortPages(
    headerPages.filter((page) => !page.parentId || !publishedIds.has(String(page.parentId))),
  )

  return (
    <header className="public-site-header">
      <div className="public-site-header-inner">
        <Link className="public-brand" to="/" aria-label={`${siteName} home`}>
          {logoMediaId ? (
            <img className="public-brand-logo" src={getPublicSiteMediaUrl(logoMediaId)} alt="" />
          ) : (
            <span className="public-brand-mark" aria-hidden="true" />
          )}
          <span className="public-brand-copy">
            <span>{siteName}</span>
            {tagline && <small className="public-brand-tagline">{tagline}</small>}
          </span>
        </Link>
        <nav className="public-site-nav" aria-label="Main navigation" ref={menuRef}>
          {topLevelPages.map((page) => {
            const pageKey = String(page.id)
            const children = sortPages(
              headerPages.filter((entry) => String(entry.parentId) === pageKey),
            )
            const isSubmenuOpen = openParentId === pageKey
            return (
              <div className="public-page-nav-group" key={page.id}>
                <Link
                  className="public-nav-link"
                  to={`/pages/${encodeURIComponent(page.slug)}`}
                  onClick={() => setOpenParentId('')}
                >
                  {page.title}
                </Link>
                {children.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="public-page-submenu-toggle"
                      aria-label={`Tampilkan subhalaman ${page.title}`}
                      aria-expanded={isSubmenuOpen}
                      aria-haspopup="true"
                      onClick={() => setOpenParentId(isSubmenuOpen ? '' : pageKey)}
                    >
                      <span className="public-nav-chevron" aria-hidden="true" />
                    </button>
                    {isSubmenuOpen && (
                      <div className="public-pages-dropdown" role="menu">
                        {children.map((child) => (
                          <Link
                            className="public-page-link public-page-sub"
                            key={child.id}
                            to={`/pages/${encodeURIComponent(child.slug)}`}
                            role="menuitem"
                            onClick={() => setOpenParentId('')}
                          >
                            {child.title}
                          </Link>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )
          })}
          {error && (
            <span className="public-pages-error" role="status" title={error}>
              Halaman tidak dapat dimuat
            </span>
          )}
          <Link className="public-nav-link public-blog-link" to="/blog">
            Blog
          </Link>
        </nav>
      </div>
    </header>
  )
}

export default PublicSiteHeader
