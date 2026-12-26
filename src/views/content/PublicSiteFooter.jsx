import React from 'react'
import { Link } from 'react-router-dom'

const sortPages = (pages) =>
  [...pages].sort((left, right) => left.title.localeCompare(right.title, 'id'))

const PublicSiteFooter = ({ footerText = '', footerBackgroundColor = '#111329', pages = [] }) => {
  const footerPages = pages.filter((page) => page.menuLocation === 'footer')
  const pagesById = new Map(pages.map((page) => [String(page.id), page]))
  const footerGroups = new Map()
  footerPages.forEach((page) => {
    const parent = page.parentId ? pagesById.get(String(page.parentId)) : null
    const group = parent || page
    footerGroups.set(String(group.id), group)
  })
  const topLevelPages = sortPages([...footerGroups.values()])
  if (!footerText && topLevelPages.length === 0) return null

  return (
    <footer
      className="public-site-footer"
      style={{ '--public-footer-background': footerBackgroundColor }}
    >
      {topLevelPages.length > 0 && (
        <nav className="public-footer-menu" aria-label="Footer navigation">
          {topLevelPages.map((page) => {
            const children = sortPages(
              footerPages.filter((entry) => String(entry.parentId) === String(page.id)),
            )
            return (
              <section className="public-footer-column" key={page.id}>
                <h2 className="public-footer-heading">
                  <Link to={`/pages/${encodeURIComponent(page.slug)}`}>{page.title}</Link>
                </h2>
                {children.length > 0 && (
                  <ul className="public-footer-links">
                    {children.map((child) => (
                      <li key={child.id}>
                        <Link to={`/pages/${encodeURIComponent(child.slug)}`}>{child.title}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </nav>
      )}
      {footerText && <div className="public-site-footer-text">{footerText}</div>}
    </footer>
  )
}

export default PublicSiteFooter
