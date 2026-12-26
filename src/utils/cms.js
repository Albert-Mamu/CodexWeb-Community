const request = async (path, options = {}) => {
  let response
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('Unable to reach the CMS API. Please try again.')
  }

  const responseText = await response.text()
  let result = {}
  if (responseText) {
    try {
      result = JSON.parse(responseText)
    } catch {
      if (!response.ok) throw new Error(responseText)
      throw new Error(`The CMS API returned an unexpected response (HTTP ${response.status}).`)
    }
  }

  if (!response.ok) {
    throw new Error(result.error || result.message || 'The request could not be completed.')
  }
  return result
}

const jsonRequest = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const DEFAULT_SITE_SETTINGS = {
  siteName: 'CodexWeb',
  tagline: '',
  footerText: '© 2026 CodexWeb. Hak cipta dilindungi.',
  footerBackgroundColor: '#111329',
  seoTitle: 'CodexWeb | Admin Dashboard',
  seoDescription: 'CodexWeb adalah ruang kerja dan blog untuk berbagi informasi.',
  allowSearchIndexing: true,
  logoMediaId: null,
  faviconMediaId: null,
}

export const getContent = (type, search = '') => {
  const query = new URLSearchParams({ type, search })
  return request(`/api/content?${query.toString()}`)
}

export const getPublishedContent = (type, search = '') => {
  const query = new URLSearchParams({ type, search })
  return request(`/api/public/content?${query.toString()}`)
}

export const getPublishedContentBySlug = (type, slug) =>
  request(`/api/public/content/${type}/${encodeURIComponent(slug)}`)

export const getPostComments = (slug) =>
  request(`/api/public/posts/${encodeURIComponent(slug)}/comments`)

export const createPostComment = (slug, body) =>
  request(`/api/public/posts/${encodeURIComponent(slug)}/comments`, jsonRequest('POST', { body }))

export const getManagedComments = () => request('/api/comments')

export const updateComment = (id, body) =>
  request(`/api/comments/${encodeURIComponent(id)}`, jsonRequest('PATCH', { body }))

export const deleteComment = (id) =>
  request(`/api/comments/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getFrontPageSettings = () => request('/api/public/front-page')

export const saveFrontPageSettings = (settings) =>
  request('/api/admin/front-page', jsonRequest('PUT', settings))

export const getPublicSiteSettings = () => request('/api/public/site-settings')

export const saveSiteSettings = (settings) =>
  request('/api/admin/site-settings', jsonRequest('PUT', settings))

export const createContent = (content) => request('/api/content', jsonRequest('POST', content))

export const updateContent = (id, content) =>
  request(`/api/content/${encodeURIComponent(id)}`, jsonRequest('PATCH', content))

export const deleteContent = (id) =>
  request(`/api/content/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getCategories = () => request('/api/categories')

export const createCategory = (category) =>
  request('/api/categories', jsonRequest('POST', category))

export const deleteCategory = (id) =>
  request(`/api/categories/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getMedia = () => request('/api/media')

export const uploadMedia = (media) => request('/api/media', jsonRequest('POST', media))

export const updateMedia = (id, media) =>
  request(`/api/media/${encodeURIComponent(id)}`, jsonRequest('PUT', media))

export const deleteMedia = (id) =>
  request(`/api/media/${encodeURIComponent(id)}`, { method: 'DELETE' })

export const getMediaFileUrl = (id) => `/api/media/${encodeURIComponent(id)}/file`

export const getPublishedMediaFileUrl = (id) => `/api/public/media/${encodeURIComponent(id)}/file`

export const getPublicSiteMediaUrl = (id) =>
  `/api/public/site-settings/media/${encodeURIComponent(id)}`
