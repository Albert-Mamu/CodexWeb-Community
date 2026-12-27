import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CAlert, CButton, CContainer, CSpinner } from '@coreui/react'
import DOMPurify from 'dompurify'
import {
  DEFAULT_SITE_SETTINGS,
  getPublishedContent,
  getPublishedContentBySlug,
  getPublishedMediaFileUrl,
  getPublicSiteSettings,
  getPublicSiteMediaUrl,
} from '../../utils/cms'
import PostComments from './PostComments'
import PublicSiteHeader from './PublicSiteHeader'
import PublicSiteFooter from './PublicSiteFooter'
import './PublicContent.scss'

const excerptFor = (html) => DOMPurify.sanitize(html || '', { ALLOWED_TAGS: [], ALLOWED_ATTR: [] })

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(date)
}

const BlogCard = ({ item }) => {
  const excerpt = excerptFor(item.body)
  const link = `/blog/${encodeURIComponent(item.slug)}`
  return (
    <article className="public-blog-card">
      <Link
        className="public-blog-card-image"
        to={link}
        aria-label={`Baca ${item.title}`}
        tabIndex={-1}
      >
        {item.featuredMediaId ? (
          <img src={getPublishedMediaFileUrl(item.featuredMediaId)} alt="" loading="lazy" />
        ) : (
          <span className="public-blog-card-image-mark" aria-hidden="true">
            CW
          </span>
        )}
      </Link>
      <div className="public-blog-card-copy">
        {formatDate(item.publishedAt || item.createdAt) && (
          <time className="public-blog-card-date" dateTime={item.publishedAt || item.createdAt}>
            {formatDate(item.publishedAt || item.createdAt)}
          </time>
        )}
        <h2 className="public-blog-card-title">
          <Link to={link}>{item.title}</Link>
        </h2>
        <p className="public-blog-card-excerpt">
          {excerpt.slice(0, 280)}
          {excerpt.length > 280 ? '...' : ''}
        </p>
        <Link className="public-blog-card-link" to={link}>
          Baca selengkapnya
        </Link>
      </div>
    </article>
  )
}

const BlogIndex = ({ items }) => {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase('id')
  const filteredItems = normalizedQuery
    ? items.filter((item) =>
        `${item.title} ${excerptFor(item.body)}`.toLocaleLowerCase('id').includes(normalizedQuery),
      )
    : items

  return (
    <main className="public-blog-container">
      <section className="public-blog-hero">
        <div className="public-blog-hero-copy">
          <p className="public-blog-kicker">BLOG CODEXWEB</p>
          <h1>Ide dan cerita untuk membuka wawasan.</h1>
          <p>Temukan artikel, kabar terbaru, dan inspirasi yang dibagikan oleh tim kami.</p>
          <span className="public-blog-count">
            {items.length} {items.length === 1 ? 'artikel' : 'artikel tersedia'}
          </span>
        </div>
        <div className="public-blog-orbit" aria-hidden="true" />
      </section>

      <section aria-labelledby="latest-posts-heading">
        <div className="public-blog-section-heading">
          <div>
            <p className="public-section-kicker">RUANG BACA</p>
            <h2 id="latest-posts-heading">Artikel terbaru</h2>
          </div>
          <div className="public-blog-controls">
            {items.length > 0 && (
              <span className="public-blog-total" aria-live="polite">
                {normalizedQuery
                  ? `${filteredItems.length} hasil`
                  : `${items.length} ${items.length === 1 ? 'artikel' : 'artikel'}`}
              </span>
            )}
            <label className="public-blog-search">
              <span>Cari artikel</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Judul atau isi artikel"
                aria-label="Cari artikel berdasarkan judul atau isi"
              />
            </label>
          </div>
        </div>
        {filteredItems.length ? (
          <div className="public-blog-grid">
            {filteredItems.map((item) => (
              <BlogCard key={item.id} item={item} />
            ))}
          </div>
        ) : normalizedQuery ? (
          <div className="public-blog-empty" role="status">
            <p className="public-section-kicker">HASIL PENCARIAN</p>
            <h3>Artikel tidak ditemukan.</h3>
            <p>Coba kata kunci lain atau periksa kembali ejaan pencarian Anda.</p>
          </div>
        ) : (
          <div className="public-blog-empty">
            <p className="public-section-kicker">SEGERA HADIR</p>
            <h3>Ruang cerita ini sedang disiapkan.</h3>
            <p>
              Belum ada artikel yang dipublikasikan. Silakan kembali lagi nanti untuk membaca
              tulisan-tulisan terbaru dari CodexWeb.
            </p>
            <Link to="/">Kembali ke beranda</Link>
          </div>
        )}
      </section>
    </main>
  )
}

const PageIndex = ({ items }) => {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase('id')
  const matchingPages = normalizedQuery
    ? items.filter((page) =>
        `${page.title} ${page.slug} ${excerptFor(page.body)}`
          .toLocaleLowerCase('id')
          .includes(normalizedQuery),
      )
    : items
  const matchingIds = new Set(matchingPages.map((page) => String(page.id)))
  const pageIds = new Set(items.map((page) => String(page.id)))
  const topLevelPages = items.filter(
    (page) =>
      (!page.parentId || !pageIds.has(String(page.parentId))) &&
      (!normalizedQuery ||
        matchingIds.has(String(page.id)) ||
        items.some(
          (child) =>
            String(child.parentId) === String(page.id) && matchingIds.has(String(child.id)),
        )),
  )

  return (
    <main className="public-pages-container">
      <section className="public-blog-hero public-pages-hero">
        <div className="public-blog-hero-copy">
          <p className="public-blog-kicker">PUSAT INFORMASI CODEXWEB</p>
          <h1>Informasi penting, siap Anda jelajahi.</h1>
          <p>Temukan panduan, kebijakan, dan informasi lainnya dari CodexWeb.</p>
          <span className="public-blog-count">
            {matchingPages.length} {matchingPages.length === 1 ? 'halaman' : 'halaman tersedia'}
          </span>
        </div>
        <div className="public-blog-orbit" aria-hidden="true" />
      </section>
      <div className="public-blog-section-heading public-pages-heading">
        <div>
          <p className="public-section-kicker">JELAJAHI</p>
          <h2>Semua halaman</h2>
        </div>
        <div className="public-blog-controls">
          <label className="public-blog-search">
            <span>Cari halaman</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Judul, slug, atau isi halaman"
              aria-label="Cari halaman berdasarkan judul, slug, atau isi"
            />
          </label>
        </div>
      </div>
      {topLevelPages.length ? (
        <div className="public-page-grid">
          {topLevelPages.map((page) => {
            const pageLink = `/pages/${encodeURIComponent(page.slug)}`
            const children = items.filter((entry) => String(entry.parentId) === String(page.id))
            const visibleChildren =
              normalizedQuery && !matchingIds.has(String(page.id))
                ? children.filter((child) => matchingIds.has(String(child.id)))
                : children
            return (
              <article className="public-page-card" key={page.id}>
                <Link
                  className="public-page-card-image"
                  to={pageLink}
                  aria-label={`Buka halaman ${page.title}`}
                  tabIndex={-1}
                >
                  {page.featuredMediaId ? (
                    <img
                      src={getPublishedMediaFileUrl(page.featuredMediaId)}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className="public-page-card-image-mark" aria-hidden="true">
                      CW
                    </span>
                  )}
                </Link>
                <div className="public-page-card-copy">
                  {(page.publishedAt || page.createdAt) && (
                    <time
                      className="public-blog-card-date"
                      dateTime={page.publishedAt || page.createdAt}
                    >
                      {formatDate(page.publishedAt || page.createdAt)}
                    </time>
                  )}
                  <h2>
                    <Link to={pageLink}>{page.title}</Link>
                  </h2>
                  {visibleChildren.length > 0 && (
                    <nav className="public-page-sublist" aria-label={`Subhalaman ${page.title}`}>
                      {visibleChildren.map((child) => (
                        <Link key={child.id} to={`/pages/${encodeURIComponent(child.slug)}`}>
                          {child.title}
                        </Link>
                      ))}
                    </nav>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="public-blog-empty">
          <h3>{normalizedQuery ? 'Halaman tidak ditemukan.' : 'Belum ada halaman.'}</h3>
          <p>
            {normalizedQuery
              ? 'Coba kata kunci lain atau periksa kembali ejaan pencarian Anda.'
              : 'Halaman yang dipublikasikan akan muncul di sini.'}
          </p>
        </div>
      )}
    </main>
  )
}

const PublicContent = ({ type }) => {
  const { slug } = useParams()
  const requestKey = `${type}:${slug || ''}`
  const [result, setResult] = useState(null)
  const [siteSettings, setSiteSettings] = useState(DEFAULT_SITE_SETTINGS)
  const [siteSettingsError, setSiteSettingsError] = useState('')
  const [navigationPages, setNavigationPages] = useState([])
  const [navigationError, setNavigationError] = useState('')

  useEffect(() => {
    let isMounted = true
    getPublicSiteSettings()
      .then((response) => {
        if (isMounted) {
          setSiteSettings({ ...DEFAULT_SITE_SETTINGS, ...response.settings })
          setSiteSettingsError('')
        }
      })
      .catch((loadError) => {
        if (isMounted) setSiteSettingsError(loadError.message)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    getPublishedContent('page')
      .then((response) => {
        if (isMounted) {
          setNavigationPages(Array.isArray(response.items) ? response.items : [])
          setNavigationError('')
        }
      })
      .catch((loadError) => {
        if (isMounted) setNavigationError(loadError.message)
      })

    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    const load = slug ? getPublishedContentBySlug(type, slug) : getPublishedContent(type)

    load
      .then((response) => {
        if (isMounted) setResult({ requestKey, ...response })
      })
      .catch((loadError) => {
        if (isMounted) setResult({ requestKey, error: loadError.message })
      })

    return () => {
      isMounted = false
    }
  }, [requestKey, slug, type])

  const isLoading = !result || result.requestKey !== requestKey
  const error = isLoading ? '' : result.error || ''
  const item = isLoading ? null : result.item || null
  const items = isLoading ? [] : result.items || []

  useEffect(() => {
    if (!item && !siteSettings) return undefined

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
    if (siteSettings?.faviconMediaId) {
      if (!metaFavicon) {
        metaFavicon = document.createElement('link')
        metaFavicon.rel = 'icon'
        document.head.appendChild(metaFavicon)
        createdFavicon = true
      }
      metaFavicon.href = getPublicSiteMediaUrl(siteSettings.faviconMediaId)
    }
    document.title = item
      ? item.seoTitle || item.title
      : siteSettings?.seoTitle || siteSettings?.siteName || 'CodexWeb'
    metaDescription.content = item
      ? item.seoDescription || item.title
      : siteSettings?.seoDescription || ''
    metaRobots.content = siteSettings?.allowSearchIndexing ? 'index,follow' : 'noindex,nofollow'

    return () => {
      document.title = previousTitle
      if (previousDescription === undefined) metaDescription.remove()
      else metaDescription.content = previousDescription
      if (previousRobots === undefined) metaRobots.remove()
      else metaRobots.content = previousRobots
      if (metaFavicon && siteSettings?.faviconMediaId) {
        if (createdFavicon) metaFavicon.remove()
        else if (previousFaviconHref === null) metaFavicon.removeAttribute('href')
        else metaFavicon.setAttribute('href', previousFaviconHref)
      }
    }
  }, [item, siteSettings])

  return (
    <div className="public-content-shell">
      <PublicSiteHeader
        siteName={siteSettings?.siteName}
        tagline={siteSettings?.tagline}
        logoMediaId={siteSettings?.logoMediaId}
        pages={navigationPages}
        error={navigationError}
      />
      {siteSettingsError && (
        <CAlert color="warning" className="public-site-settings-warning mb-0" role="status">
          Pengaturan situs belum dapat dimuat: {siteSettingsError}
        </CAlert>
      )}
      {isLoading ? (
        <div className="py-5 text-center">
          <CSpinner color="primary" />
        </div>
      ) : error ? (
        <CContainer className="py-5" style={{ maxWidth: '900px' }}>
          <CAlert color="warning">{error}</CAlert>
          <CButton as={Link} to={type === 'post' ? '/blog' : '/pages'} color="primary">
            Kembali
          </CButton>
        </CContainer>
      ) : slug ? (
        <main className="public-content-page">
          <div className="public-article-container">
            <Link to={type === 'post' ? '/blog' : '/pages'} className="public-article-back">
              {type === 'post' ? 'Semua artikel' : 'Semua halaman'}
            </Link>
            <article className="public-article">
              <h1>{item.title}</h1>
              {(item.publishedAt || item.createdAt || item.authorName) && (
                <div className="public-article-meta">
                  {(item.publishedAt || item.createdAt) && (
                    <time dateTime={item.publishedAt || item.createdAt}>
                      {formatDate(item.publishedAt || item.createdAt)}
                    </time>
                  )}
                  {item.authorName && <span>Oleh {item.authorName}</span>}
                </div>
              )}
              {item.featuredMediaId && (
                <img
                  src={getPublishedMediaFileUrl(item.featuredMediaId)}
                  alt={item.title}
                  className="public-article-featured"
                />
              )}
              <div
                className="public-article-body"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(item.body || '') }}
              />
              {type === 'post' && <PostComments slug={item.slug} />}
            </article>
          </div>
        </main>
      ) : (
        <main className="public-content-page">
          {type === 'post' ? <BlogIndex items={items} /> : <PageIndex items={items} />}
        </main>
      )}
      {!isLoading && !error && (
        <PublicSiteFooter
          footerText={siteSettings?.footerText}
          footerBackgroundColor={siteSettings?.footerBackgroundColor}
          pages={navigationPages}
        />
      )}
    </div>
  )
}

export default PublicContent
