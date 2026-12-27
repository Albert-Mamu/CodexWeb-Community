require('dotenv').config()

const { randomBytes, randomUUID, createHash, createHmac, timingSafeEqual } = require('node:crypto')
const { execFile } = require('node:child_process')
const http = require('node:http')
const net = require('node:net')
const os = require('node:os')
const { promisify } = require('node:util')
const { createDatabaseClient, getDatabaseConfig, isDuplicateEntryError } = require('./database')
const { hashPassword, verifyPassword } = require('./auth')

const execFileAsync = promisify(execFile)
const SESSION_COOKIE = 'codexweb_session'
const GOOGLE_OAUTH_COOKIE = 'codexweb_google_oauth'
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const BODY_LIMIT = 16 * 1024
const PROFILE_BODY_LIMIT = 4 * 1024 * 1024 + 16 * 1024
const CONTENT_BODY_LIMIT = 1024 * 1024
const FRONT_PAGE_BODY_LIMIT = 64 * 1024
const COMMENT_BODY_LIMIT = 32 * 1024
const COMMENT_TEXT_LIMIT = 5000
const PROFILE_PHOTO_LIMIT = 3 * 1024 * 1024
const LOGIN_FAILURE_LIMIT = 5
const LOGIN_FAILURE_WINDOW = 60 * 60 * 1000
const LOGIN_BLOCK_LENGTH = 60 * 60 * 1000
const SESSION_LENGTH = 24 * 60 * 60 * 1000
const REMEMBERED_SESSION_LENGTH = 30 * SESSION_LENGTH
const GOOGLE_OAUTH_TRANSACTION_LENGTH = 10 * 60 * 1000
const DEFAULT_SITE_SETTINGS = {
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
const DEFAULT_FRONT_PAGE_SETTINGS = {
  slides: [
    {
      eyebrow: 'CODEXWEB / ADMIN WORKSPACE',
      title: 'CodexWeb is here. Your workspace, finally clear.',
      description:
        'A modern admin workspace for your team. Review key activity, explore dashboard tools, and manage everyday work in one responsive interface.',
      imageMediaId: null,
      imageAlt: '',
    },
    {
      eyebrow: 'The problem',
      title: 'Admin work can feel scattered. Bring your daily tools together in one place.',
      description:
        'Switching between disconnected tools makes routine work harder than it needs to be. CodexWeb gives teams a clear starting point for everyday administration.',
      imageMediaId: null,
      imageAlt: '',
    },
    {
      eyebrow: 'A workspace for your team',
      title: 'Meet CodexWeb. Your work, clearly organized.',
      description:
        'CodexWeb brings a responsive dashboard, useful tools, and clear navigation together in one place. Sign in to explore your workspace.',
      imageMediaId: null,
      imageAlt: '',
    },
    {
      eyebrow: "What's new",
      title: 'Tools to help your team work clearly.',
      description:
        'Start with an at-a-glance dashboard, then move smoothly into the tools and workflows your team uses every day.',
      imageMediaId: null,
      imageAlt: '',
    },
    {
      eyebrow: 'Welcome to CodexWeb',
      title: 'Start exploring your workspace.',
      description:
        'Sign in to continue to your dashboard, or create an account to get started with CodexWeb.',
      imageMediaId: null,
      imageAlt: '',
    },
  ],
}

const readSystemMetrics = async () => {
  const totalMemoryBytes = os.totalmem()
  const availableMemoryBytes = os.freemem()
  let diskTotalBytes
  let diskAvailableBytes
  let diskScope

  if (process.platform === 'win32') {
    const script = `
      $ErrorActionPreference = 'Stop'
      $drives = @(Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DriveType = 3")
      if ($drives.Count -eq 0) { throw 'No fixed drives were found.' }
      [PSCustomObject]@{
        diskTotalBytes = ($drives | Measure-Object -Property Size -Sum).Sum
        diskAvailableBytes = ($drives | Measure-Object -Property FreeSpace -Sum).Sum
      } | ConvertTo-Json -Depth 3 -Compress
    `
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 10000, maxBuffer: 1024 * 1024, windowsHide: true },
    )
    const result = JSON.parse(stdout)
    diskTotalBytes = Number(result.diskTotalBytes)
    diskAvailableBytes = Number(result.diskAvailableBytes)
    diskScope = 'Semua drive lokal'
  } else {
    const diskResult = await execFileAsync('df', ['-Pk', '/'], {
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    })
    const diskRow = diskResult.stdout.trim().split(/\r?\n/).slice(1).find(Boolean)
    const diskFields = diskRow ? diskRow.trim().split(/\s+/) : []
    if (diskFields.length < 4) throw new Error('Unable to read disk usage.')
    diskTotalBytes = Number(diskFields[1]) * 1024
    diskAvailableBytes = Number(diskFields[3]) * 1024
    diskScope = 'Volume root (/)'
  }

  if (
    !Number.isFinite(diskTotalBytes) ||
    diskTotalBytes <= 0 ||
    !Number.isFinite(diskAvailableBytes)
  ) {
    throw new Error('The system returned invalid disk metrics.')
  }

  return {
    memory: {
      totalBytes: totalMemoryBytes,
      usedBytes: totalMemoryBytes - availableMemoryBytes,
      availableBytes: availableMemoryBytes,
    },
    disk: {
      totalBytes: diskTotalBytes,
      usedBytes: diskTotalBytes - diskAvailableBytes,
      availableBytes: diskAvailableBytes,
      scope: diskScope,
    },
  }
}

let dummyPasswordHashPromise

const getApiPort = () => {
  const value = process.env.API_PORT || '3001'
  const port = Number(value)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535')
  }
  return port
}

const sendJson = (response, statusCode, payload, headers = {}) => {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  })
  response.end(JSON.stringify(payload))
}

const createHttpError = (statusCode, message, googleError) => {
  const error = new Error(message)
  error.statusCode = statusCode
  if (googleError) error.googleError = googleError
  return error
}

const readJsonBody = (request, bodyLimit = BODY_LIMIT) =>
  new Promise((resolve, reject) => {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
      reject(createHttpError(415, 'Content-Type must be application/json'))
      request.resume()
      return
    }

    let byteLength = 0
    let tooLarge = false
    const chunks = []

    request.on('data', (chunk) => {
      byteLength += chunk.length
      if (byteLength > bodyLimit) {
        tooLarge = true
        chunks.length = 0
        return
      }
      if (!tooLarge) chunks.push(chunk)
    })

    request.on('end', () => {
      if (tooLarge) {
        reject(createHttpError(413, 'Request body is too large'))
        return
      }

      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (body === null || typeof body !== 'object' || Array.isArray(body)) {
          throw new Error('JSON body must be an object')
        }
        resolve(body)
      } catch {
        reject(createHttpError(400, 'Request body must be valid JSON'))
      }
    })

    request.on('error', reject)
  })

const hashSessionToken = (token) => createHash('sha256').update(token).digest('hex')

const getCookieValue = (request, name) => {
  const cookieHeader = request.headers.cookie || ''
  for (const cookie of cookieHeader.split(';')) {
    const separator = cookie.indexOf('=')
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue
    return cookie.slice(separator + 1).trim()
  }
  return null
}

const getSessionToken = (request) => {
  const token = getCookieValue(request, SESSION_COOKIE)
  return token && SESSION_TOKEN_PATTERN.test(token) ? token : null
}

const sessionCookie = (token, maxAge, secure) =>
  `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`

const clearSessionCookie = (secure) =>
  `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`

const googleOAuthCookie = (payload, clientSecret, secure) => {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const signature = createHmac('sha256', clientSecret).update(encodedPayload).digest('base64url')
  return `${GOOGLE_OAUTH_COOKIE}=${encodedPayload}.${signature}; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=600${secure ? '; Secure' : ''}`
}

const clearGoogleOAuthCookie = (secure) =>
  `${GOOGLE_OAUTH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/google; Max-Age=0${secure ? '; Secure' : ''}`

const verifyGoogleOAuthCookie = (value, clientSecret) => {
  if (!value) return null
  const [encodedPayload, providedSignature, ...extraParts] = value.split('.')
  if (!encodedPayload || !providedSignature || extraParts.length > 0) return null

  const expectedSignature = createHmac('sha256', clientSecret)
    .update(encodedPayload)
    .digest('base64url')
  const providedSignatureBuffer = Buffer.from(providedSignature, 'base64url')
  const expectedSignatureBuffer = Buffer.from(expectedSignature, 'base64url')
  if (
    providedSignatureBuffer.length !== expectedSignatureBuffer.length ||
    !timingSafeEqual(providedSignatureBuffer, expectedSignatureBuffer)
  ) {
    return null
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))
    if (
      typeof payload.state !== 'string' ||
      typeof payload.codeVerifier !== 'string' ||
      !['login', 'register'].includes(payload.mode) ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= Date.now()
    ) {
      return null
    }
    return payload
  } catch {
    return null
  }
}

const getGoogleOAuthConfig = () => ({
  clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  redirectUri: (process.env.GOOGLE_REDIRECT_URI || '').trim(),
})

const isAllowedGoogleRedirectUri = (redirectUri) => {
  try {
    const { hostname, protocol } = new URL(redirectUri)
    return (
      protocol === 'https:' ||
      (protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname))
    )
  } catch {
    return false
  }
}

const isGoogleOAuthConfigured = (config) =>
  Boolean(config.clientId && config.clientSecret && config.redirectUri) &&
  isAllowedGoogleRedirectUri(config.redirectUri)

const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '')

const isValidEmail = (email) => email.length <= 191 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

const normalizeUsername = (username) =>
  typeof username === 'string' ? username.trim().toLowerCase() : ''

const isValidUsername = (username) => /^[a-z0-9._-]{3,32}$/.test(username)

const parseProfilePhoto = (dataUrl, subject = 'The profile photo') => {
  if (typeof dataUrl !== 'string') {
    throw createHttpError(400, `${subject} must be a PNG, JPEG, or WebP image.`)
  }

  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl)
  if (!match) {
    throw createHttpError(400, `${subject} must be a PNG, JPEG, or WebP image.`)
  }

  const [, mimeType, encodedImage] = match
  const image = Buffer.from(encodedImage, 'base64')
  const hasValidSignature =
    (mimeType === 'image/png' &&
      image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (mimeType === 'image/jpeg' &&
      image.length >= 3 &&
      image[0] === 255 &&
      image[1] === 216 &&
      image[2] === 255) ||
    (mimeType === 'image/webp' &&
      image.length >= 12 &&
      image.toString('ascii', 0, 4) === 'RIFF' &&
      image.toString('ascii', 8, 12) === 'WEBP')

  if (
    image.length === 0 ||
    image.length > PROFILE_PHOTO_LIMIT ||
    image.toString('base64') !== encodedImage ||
    !hasValidSignature
  ) {
    throw createHttpError(400, `${subject} is invalid or exceeds the 3 MB limit.`)
  }

  return { data: image.toString('base64'), mimeType }
}

const parseContentInput = (body) => {
  const type = body.type
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : ''
  const contentBody = typeof body.body === 'string' ? body.body : ''
  const status = body.status
  const seoTitle = typeof body.seoTitle === 'string' ? body.seoTitle.trim() : ''
  const seoDescription = typeof body.seoDescription === 'string' ? body.seoDescription.trim() : ''
  const categoryIds = Array.isArray(body.categoryIds) ? [...new Set(body.categoryIds)] : []
  const featuredMediaId =
    body.featuredMediaId === null || body.featuredMediaId === undefined
      ? null
      : body.featuredMediaId
  const menuLocation = body.menuLocation === undefined ? 'header' : body.menuLocation
  const parentId =
    body.parentId === null || body.parentId === undefined || body.parentId === ''
      ? null
      : body.parentId

  if (
    (body.body !== undefined && typeof body.body !== 'string') ||
    (body.seoTitle !== undefined && typeof body.seoTitle !== 'string') ||
    (body.seoDescription !== undefined && typeof body.seoDescription !== 'string') ||
    (body.categoryIds !== undefined && !Array.isArray(body.categoryIds)) ||
    (body.parentId !== undefined &&
      body.parentId !== null &&
      body.parentId !== '' &&
      typeof body.parentId !== 'string') ||
    (body.menuLocation !== undefined && typeof body.menuLocation !== 'string') ||
    !['post', 'page'].includes(type) ||
    (type === 'post' && parentId !== null) ||
    (type === 'post' && menuLocation !== 'header') ||
    (type === 'page' && !['header', 'footer'].includes(menuLocation)) ||
    title.length < 1 ||
    title.length > 255 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    slug.length > 191 ||
    contentBody.length > 750_000 ||
    !['draft', 'published'].includes(status) ||
    seoTitle.length > 255 ||
    seoDescription.length > 320 ||
    categoryIds.length > 50 ||
    categoryIds.some((id) => typeof id !== 'string' || id.length > 64) ||
    (featuredMediaId !== null &&
      (typeof featuredMediaId !== 'string' || featuredMediaId.length > 64)) ||
    (parentId !== null && parentId.length > 64)
  ) {
    throw createHttpError(400, 'Enter valid content, status, SEO, categories, and media details.')
  }

  return {
    type,
    title,
    slug,
    body: contentBody,
    status,
    seoTitle,
    seoDescription,
    categoryIds,
    featuredMediaId,
    menuLocation,
    parentId,
  }
}

const parseFrontPageInput = (body) => {
  if (
    !Array.isArray(body.slides) ||
    body.slides.length !== DEFAULT_FRONT_PAGE_SETTINGS.slides.length
  ) {
    throw createHttpError(400, 'Front-page settings must include all five slides.')
  }

  const slides = body.slides.map((slide) => ({
    eyebrow: typeof slide.eyebrow === 'string' ? slide.eyebrow.trim() : '',
    title: typeof slide.title === 'string' ? slide.title.trim() : '',
    description: typeof slide.description === 'string' ? slide.description.trim() : '',
    imageMediaId: slide.imageMediaId === '' ? null : slide.imageMediaId,
    imageAlt: typeof slide.imageAlt === 'string' ? slide.imageAlt.trim() : '',
  }))
  const invalidSlide = slides.some(
    (slide) =>
      !slide.eyebrow ||
      slide.eyebrow.length > 120 ||
      !slide.title ||
      slide.title.length > 255 ||
      !slide.description ||
      slide.description.length > 1000 ||
      slide.imageAlt.length > 255 ||
      (slide.imageMediaId !== null &&
        (typeof slide.imageMediaId !== 'string' ||
          !/^[A-Za-z0-9-]{1,64}$/.test(slide.imageMediaId))),
  )
  if (invalidSlide) {
    throw createHttpError(400, 'Enter valid text and image details for each front-page slide.')
  }
  return { slides }
}

const parseSiteSettingsInput = (body) => {
  const allowedFields = new Set([
    'siteName',
    'tagline',
    'footerText',
    'footerBackgroundColor',
    'seoTitle',
    'seoDescription',
    'allowSearchIndexing',
    'logoMediaId',
    'faviconMediaId',
  ])
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((field) => !allowedFields.has(field))
  ) {
    throw createHttpError(400, 'Enter only supported site settings.')
  }

  const settings = {
    siteName: typeof body.siteName === 'string' ? body.siteName.trim() : '',
    tagline: typeof body.tagline === 'string' ? body.tagline.trim() : '',
    footerText: typeof body.footerText === 'string' ? body.footerText.trim() : '',
    footerBackgroundColor:
      typeof body.footerBackgroundColor === 'string'
        ? body.footerBackgroundColor.trim()
        : DEFAULT_SITE_SETTINGS.footerBackgroundColor,
    seoTitle: typeof body.seoTitle === 'string' ? body.seoTitle.trim() : '',
    seoDescription: typeof body.seoDescription === 'string' ? body.seoDescription.trim() : '',
    allowSearchIndexing: body.allowSearchIndexing,
    logoMediaId:
      body.logoMediaId === '' || body.logoMediaId === undefined ? null : body.logoMediaId,
    faviconMediaId:
      body.faviconMediaId === '' || body.faviconMediaId === undefined ? null : body.faviconMediaId,
  }
  const invalidMediaId = [settings.logoMediaId, settings.faviconMediaId].some(
    (mediaId) =>
      mediaId !== null && (typeof mediaId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(mediaId)),
  )
  if (
    !settings.siteName ||
    settings.siteName.length > 100 ||
    settings.tagline.length > 180 ||
    settings.footerText.length > 500 ||
    !/^#[0-9a-fA-F]{6}$/.test(settings.footerBackgroundColor) ||
    !settings.seoTitle ||
    settings.seoTitle.length > 255 ||
    !settings.seoDescription ||
    settings.seoDescription.length > 320 ||
    typeof settings.allowSearchIndexing !== 'boolean' ||
    invalidMediaId
  ) {
    throw createHttpError(400, 'Enter valid site identity, footer, and SEO settings.')
  }
  return settings
}

const parseCommentInput = (body) => {
  const text = typeof body.body === 'string' ? body.body.trim() : ''
  if (!text || text.length > COMMENT_TEXT_LIMIT) {
    throw createHttpError(400, `Comments must be between 1 and ${COMMENT_TEXT_LIMIT} characters.`)
  }
  return text
}

const validatePageParent = async (database, values, existing = null) => {
  if (
    existing?.type === 'page' &&
    (values.type !== 'page' || (!existing.parent_id && values.parentId)) &&
    (await database.hasChildPages(existing.id))
  ) {
    throw createHttpError(400, 'A page with subpages cannot be moved under another page.')
  }
  if (values.type !== 'page' || !values.parentId) return

  const parent = await database.findContentById(values.parentId)
  if (!parent || parent.type !== 'page' || parent.parent_id || parent.id === existing?.id) {
    throw createHttpError(400, 'Choose a main page as the parent.')
  }
}

const publicContent = (content, includePublicMediaUrls = false) => ({
  id: content.id,
  type: content.type,
  title: content.title,
  slug: content.slug,
  body: includePublicMediaUrls
    ? content.body.replace(/\/api\/media\/([A-Za-z0-9-]+)\/file/g, '/api/public/media/$1/file')
    : content.body,
  status: content.status,
  publishedAt: content.published_at,
  seoTitle: content.seo_title || '',
  seoDescription: content.seo_description || '',
  categoryIds: content.category_ids || [],
  featuredMediaId: content.featured_media_id || null,
  parentId: content.parent_id || null,
  menuLocation: content.menu_location || 'header',
  createdAt: content.created_at,
  updatedAt: content.updated_at,
  ...(includePublicMediaUrls && content.author_name ? { authorName: content.author_name } : {}),
})

const publicComment = (comment) => ({
  id: comment.id,
  body: comment.body,
  author_name: comment.author_name,
  created_at: comment.created_at,
  updated_at: comment.updated_at,
})

const publicUser = (user) => ({
  id: user.id,
  fullName: user.full_name || user.fullName || user.name,
  username: user.username,
  email: user.email,
  gender: user.gender || null,
  phoneNumber: user.phone_number || user.phoneNumber || null,
  address: user.address || null,
  photoUrl: user.has_photo ? `/api/auth/profile/photo?v=${Date.now()}` : null,
  active: Boolean(user.active),
  role: user.role,
})

const managedUser = (user) => ({
  id: user.id,
  fullName: user.full_name || user.fullName || user.name,
  username: user.username,
  email: user.email,
  gender: user.gender || '',
  phoneNumber: user.phone_number || user.phoneNumber || '',
  address: user.address || '',
  active: Boolean(user.active),
  role: user.role,
})

const getDummyPasswordHash = () => {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword(randomBytes(32).toString('hex'))
  }
  return dummyPasswordHashPromise
}

const normalizeIpAddress = (address) =>
  address.startsWith('::ffff:') ? address.slice(7) : address.toLowerCase()

const getClientIpAddress = (request) => {
  const address = request.socket.remoteAddress
  if (!address || net.isIP(address) === 0) {
    throw new Error('Unable to determine the client IP address.')
  }
  return normalizeIpAddress(address)
}

const createApiServer = (
  database,
  {
    client,
    secureCookies = false,
    googleOAuth = getGoogleOAuthConfig(),
    fetchImplementation = globalThis.fetch,
    getSystemMetrics = readSystemMetrics,
    getCurrentTime = () => Date.now(),
  },
) => {
  const checkIpBlock = async (request, response) => {
    const ipAddress = getClientIpAddress(request)
    const block = await database.findActiveIpBlock(ipAddress, getCurrentTime())
    if (!block) return false
    const retryAfter = block.is_permanent
      ? undefined
      : Math.max(1, Math.ceil((Number(block.expires_at) - getCurrentTime()) / 1000))
    sendJson(
      response,
      429,
      {
        error: block.is_permanent
          ? 'This IP address is permanently blocked.'
          : 'Too many failed login attempts. Try again after one hour.',
      },
      retryAfter ? { 'Retry-After': String(retryAfter) } : {},
    )
    return true
  }

  const requireAdmin = async (request, response) => {
    const token = getSessionToken(request)
    const tokenHash = token ? hashSessionToken(token) : null
    const session = tokenHash ? await database.findSession(tokenHash) : null
    if (!session || Number(session.expires_at) <= Date.now() || !session.active) {
      if (session) await database.deleteSession(tokenHash)
      sendJson(
        response,
        401,
        { error: 'Authentication required.' },
        { 'Set-Cookie': clearSessionCookie(secureCookies) },
      )
      return null
    }
    if (String(session.role).toLowerCase() !== 'admin') {
      sendJson(response, 403, { error: 'Administrator access is required.' })
      return null
    }
    return session
  }

  let databaseInitialization
  const initializeDatabase = () => {
    if (!database.initialize) return Promise.resolve()
    if (!databaseInitialization) {
      databaseInitialization = Promise.resolve()
        .then(() => database.initialize())
        .catch((error) => {
          databaseInitialization = null
          throw error
        })
    }
    return databaseInitialization
  }

  const requireSession = async (request, response) => {
    const token = getSessionToken(request)
    const tokenHash = token ? hashSessionToken(token) : null
    const session = tokenHash ? await database.findSession(tokenHash) : null
    if (!session || Number(session.expires_at) <= Date.now() || !session.active) {
      if (session) await database.deleteSession(tokenHash)
      sendJson(
        response,
        401,
        { error: 'Authentication required.' },
        { 'Set-Cookie': clearSessionCookie(secureCookies) },
      )
      return null
    }
    return session
  }

  const server = http.createServer(async (request, response) => {
    let pathname
    let requestUrl
    try {
      requestUrl = new URL(request.url, 'http://localhost')
      pathname = requestUrl.pathname
      const adminUserPathMatch = pathname.match(/^\/api\/admin\/users\/([A-Za-z0-9-]+)$/)
      const adminIpBlockPathMatch = pathname.match(/^\/api\/admin\/ip-blacklist\/([^/]+)$/)
      const adminIpPermanentPathMatch = pathname.match(
        /^\/api\/admin\/ip-blacklist\/([^/]+)\/permanent$/,
      )
      const contentPathMatch = pathname.match(/^\/api\/content\/([A-Za-z0-9-]+)$/)
      const categoryPathMatch = pathname.match(/^\/api\/categories\/([A-Za-z0-9-]+)$/)
      const mediaPathMatch = pathname.match(/^\/api\/media\/([A-Za-z0-9-]+)(\/file)?$/)
      const publicFrontPageMediaMatch = pathname.match(
        /^\/api\/public\/front-page\/media\/([A-Za-z0-9-]+)$/,
      )
      const publicSiteMediaMatch = pathname.match(
        /^\/api\/public\/site-settings\/media\/([A-Za-z0-9-]+)$/,
      )
      const publicContentPathMatch = pathname.match(
        /^\/api\/public\/content\/(post|page)\/([a-z0-9-]+)$/,
      )
      const publicPostCommentsMatch = pathname.match(
        /^\/api\/public\/posts\/([a-z0-9-]+)\/comments$/,
      )
      const commentPathMatch = pathname.match(/^\/api\/comments\/([A-Za-z0-9-]+)$/)
      const publicMediaPathMatch = pathname.match(/^\/api\/public\/media\/([A-Za-z0-9-]+)\/file$/)

      await initializeDatabase()

      if (pathname === '/api/health/db' && request.method === 'GET') {
        try {
          await database.ping()
          sendJson(response, 200, { status: 'connected', client })
        } catch (error) {
          console.error('Database health check failed:', error)
          sendJson(response, 503, { status: 'disconnected', client })
        }
        return
      }

      if (pathname === '/api/dashboard' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return
        const isAdmin = String(session.role).toLowerCase() === 'admin'
        if (isAdmin) {
          const [counts, system] = await Promise.all([
            database.getDashboardCounts({ includeUsers: true }),
            getSystemMetrics(),
          ])
          sendJson(response, 200, { counts, system })
          return
        }

        const counts = await database.getDashboardCounts({ authorId: session.id })
        sendJson(response, 200, { counts })
        return
      }

      if (pathname === '/api/auth/google/start' && request.method === 'GET') {
        if (await checkIpBlock(request, response)) return
        const mode = requestUrl.searchParams.get('mode')
        if (!['login', 'register'].includes(mode)) {
          sendJson(response, 400, {
            error: 'Google authentication mode must be login or register.',
          })
          return
        }
        if (!isGoogleOAuthConfigured(googleOAuth)) {
          response.writeHead(302, {
            'Cache-Control': 'no-store',
            Location: '/authentication/google/callback?error=configuration_missing',
          })
          response.end()
          return
        }

        const state = randomBytes(32).toString('base64url')
        const codeVerifier = randomBytes(32).toString('base64url')
        const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
        const authorizationUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
        authorizationUrl.search = new URLSearchParams({
          client_id: googleOAuth.clientId,
          redirect_uri: googleOAuth.redirectUri,
          response_type: 'code',
          scope: 'openid email profile',
          state,
          code_challenge: codeChallenge,
          code_challenge_method: 'S256',
          prompt: 'select_account',
        }).toString()

        response.writeHead(302, {
          'Cache-Control': 'no-store',
          Location: authorizationUrl.toString(),
          'Set-Cookie': googleOAuthCookie(
            {
              state,
              codeVerifier,
              mode,
              expiresAt: Date.now() + GOOGLE_OAUTH_TRANSACTION_LENGTH,
            },
            googleOAuth.clientSecret,
            secureCookies,
          ),
        })
        response.end()
        return
      }

      if (pathname === '/api/auth/register' && request.method === 'POST') {
        const body = await readJsonBody(request)
        const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
        const username = normalizeUsername(body.username)
        const email = normalizeEmail(body.email)
        const password = typeof body.password === 'string' ? body.password : ''
        const gender = typeof body.gender === 'string' ? body.gender.trim() : ''
        const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
        const address = typeof body.address === 'string' ? body.address.trim() : ''
        const allowedGenders = ['Male', 'Female']

        if (
          fullName.length < 1 ||
          fullName.length > 100 ||
          !isValidUsername(username) ||
          !isValidEmail(email) ||
          !allowedGenders.includes(gender) ||
          phoneNumber.length > 30 ||
          address.length > 500 ||
          password.length < 8 ||
          password.length > 128 ||
          Buffer.byteLength(password, 'utf8') > 512
        ) {
          sendJson(response, 400, {
            error:
              'Enter a full name, valid username and email, and password between 8 and 128 characters.',
          })
          return
        }

        const user = {
          id: randomUUID(),
          name: fullName,
          fullName,
          username,
          email,
          gender: gender || null,
          phoneNumber: phoneNumber || null,
          address: address || null,
          passwordHash: await hashPassword(password),
          active: true,
          role: 'User',
        }

        try {
          await database.createUser(user)
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, {
              error: 'An account with this username or email already exists.',
            })
            return
          }
          throw error
        }

        sendJson(response, 201, {
          message: 'Account created. You can now sign in.',
          user: publicUser(user),
        })
        return
      }

      if (pathname === '/api/auth/login' && request.method === 'POST') {
        const clientIpAddress = getClientIpAddress(request)
        if (await checkIpBlock(request, response)) return
        const body = await readJsonBody(request)
        const identifier = normalizeEmail(body.identifier ?? body.email)
        const password = typeof body.password === 'string' ? body.password : ''

        if (
          (!isValidEmail(identifier) && !isValidUsername(identifier)) ||
          password.length === 0 ||
          password.length > 128
        ) {
          sendJson(response, 400, { error: 'Enter a valid username or email and password.' })
          return
        }

        const user = await database.findUserByIdentifier(identifier)
        const passwordHash = user ? user.password_hash : await getDummyPasswordHash()
        const passwordMatches = await verifyPassword(password, passwordHash)
        if (!user || !passwordMatches || !user.active) {
          const failedAttempts = await database.recordFailedLoginAttempt({
            ipAddress: clientIpAddress,
            now: getCurrentTime(),
            windowMs: LOGIN_FAILURE_WINDOW,
          })
          if (failedAttempts >= LOGIN_FAILURE_LIMIT) {
            const expiresAt = getCurrentTime() + LOGIN_BLOCK_LENGTH
            await database.createTemporaryIpBlock({ ipAddress: clientIpAddress, expiresAt })
            sendJson(
              response,
              429,
              { error: 'Too many failed login attempts. This IP address is blocked for one hour.' },
              { 'Retry-After': String(Math.ceil(LOGIN_BLOCK_LENGTH / 1000)) },
            )
            return
          }
          sendJson(response, 401, { error: 'Invalid username/email or password.' })
          return
        }

        await database.clearLoginAttempts(clientIpAddress)
        const remember = body.remember === true
        const duration = remember ? REMEMBERED_SESSION_LENGTH : SESSION_LENGTH
        const token = randomBytes(32).toString('base64url')
        await database.deleteExpiredSessions(Date.now())
        await database.createSession({
          tokenHash: hashSessionToken(token),
          userId: user.id,
          expiresAt: Date.now() + duration,
        })

        sendJson(
          response,
          200,
          { user: publicUser(user) },
          { 'Set-Cookie': sessionCookie(token, duration / 1000, secureCookies) },
        )
        return
      }

      if (pathname === '/api/auth/session' && request.method === 'GET') {
        const token = getSessionToken(request)
        if (!token) {
          sendJson(response, 401, { error: 'Authentication required.' })
          return
        }

        const session = await database.findSession(hashSessionToken(token))
        if (!session || Number(session.expires_at) <= Date.now()) {
          if (session) await database.deleteSession(hashSessionToken(token))
          sendJson(
            response,
            401,
            { error: 'Authentication required.' },
            { 'Set-Cookie': clearSessionCookie(secureCookies) },
          )
          return
        }

        sendJson(response, 200, { user: publicUser(session) })
        return
      }

      if (pathname === '/api/public/content' && request.method === 'GET') {
        const type = requestUrl.searchParams.get('type') || 'post'
        const search = (requestUrl.searchParams.get('search') || '').trim()
        if (!['post', 'page'].includes(type) || search.length > 120) {
          sendJson(response, 400, { error: 'Choose a valid content type and search term.' })
          return
        }
        const items = await database.listContent({ type, search, publishedOnly: true })
        sendJson(response, 200, {
          items: items.map((item) => publicContent(item, true)),
          total: items.length,
        })
        return
      }

      if (publicPostCommentsMatch && request.method === 'GET') {
        const post = await database.findPublishedContentBySlug('post', publicPostCommentsMatch[1])
        if (!post) {
          sendJson(response, 404, { error: 'Published post not found.' })
          return
        }
        const comments = await database.listPublicComments(post.id)
        sendJson(response, 200, { comments: comments.map(publicComment) })
        return
      }

      if (publicPostCommentsMatch && request.method === 'POST') {
        const session = await requireSession(request, response)
        if (!session) return
        const post = await database.findPublishedContentBySlug('post', publicPostCommentsMatch[1])
        if (!post) {
          sendJson(response, 404, { error: 'Published post not found.' })
          return
        }
        const body = parseCommentInput(await readJsonBody(request, COMMENT_BODY_LIMIT))
        const id = randomUUID()
        await database.createComment({
          id,
          postId: post.id,
          authorId: session.id,
          authorName: session.full_name || session.name || session.username,
          body,
        })
        const comment = await database.findCommentById(id)
        sendJson(response, 201, {
          message: 'Comment posted.',
          comment: publicComment(comment),
        })
        return
      }

      if (pathname === '/api/public/front-page' && request.method === 'GET') {
        const savedSettings = await database.getFrontPageSettings()
        const slides = Array.isArray(savedSettings?.slides)
          ? DEFAULT_FRONT_PAGE_SETTINGS.slides.map((defaults, index) => ({
              ...defaults,
              ...(savedSettings.slides[index] || {}),
            }))
          : savedSettings
            ? [
                { ...DEFAULT_FRONT_PAGE_SETTINGS.slides[0], ...savedSettings },
                ...DEFAULT_FRONT_PAGE_SETTINGS.slides.slice(1),
              ]
            : DEFAULT_FRONT_PAGE_SETTINGS.slides
        sendJson(response, 200, { settings: { slides } })
        return
      }

      if (pathname === '/api/public/site-settings' && request.method === 'GET') {
        const savedSettings = await database.getSiteSettings()
        sendJson(response, 200, {
          settings: { ...DEFAULT_SITE_SETTINGS, ...(savedSettings || {}) },
        })
        return
      }

      if (publicSiteMediaMatch && request.method === 'GET') {
        const media = await database.findSiteSettingsMediaById(publicSiteMediaMatch[1])
        if (!media) {
          sendJson(response, 404, { error: 'Site logo or favicon not found.' })
          return
        }
        const image = Buffer.from(media.data, 'base64')
        response.writeHead(200, {
          'Cache-Control': 'public, max-age=3600',
          'Content-Length': image.length,
          'Content-Type': media.mime_type,
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(image)
        return
      }

      if (pathname === '/api/admin/site-settings' && request.method === 'PUT') {
        const session = await requireAdmin(request, response)
        if (!session) return
        const settings = parseSiteSettingsInput(await readJsonBody(request, BODY_LIMIT))
        for (const mediaId of [settings.logoMediaId, settings.faviconMediaId]) {
          if (mediaId && !(await database.findMediaById(mediaId))) {
            throw createHttpError(400, 'Select a logo or favicon that exists in the media library.')
          }
        }
        await database.saveSiteSettings(settings)
        sendJson(response, 200, { message: 'Site settings saved.', settings })
        return
      }

      if (publicFrontPageMediaMatch && request.method === 'GET') {
        const media = await database.findFrontPageMediaById(publicFrontPageMediaMatch[1])
        if (!media) {
          sendJson(response, 404, { error: 'Front-page image not found.' })
          return
        }
        const image = Buffer.from(media.data, 'base64')
        response.writeHead(200, {
          'Cache-Control': 'public, max-age=3600',
          'Content-Length': image.length,
          'Content-Type': media.mime_type,
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(image)
        return
      }

      if (publicContentPathMatch && request.method === 'GET') {
        const [, type, slug] = publicContentPathMatch
        const item = await database.findPublishedContentBySlug(type, slug)
        if (!item) {
          sendJson(response, 404, { error: 'Published content not found.' })
          return
        }
        sendJson(response, 200, { item: publicContent(item, true) })
        return
      }

      if (publicMediaPathMatch && request.method === 'GET') {
        const media = await database.findPublicMediaById(publicMediaPathMatch[1])
        if (!media) {
          sendJson(response, 404, { error: 'Published media item not found.' })
          return
        }
        const image = Buffer.from(media.data, 'base64')
        response.writeHead(200, {
          'Cache-Control': 'public, max-age=3600',
          'Content-Length': image.length,
          'Content-Type': media.mime_type,
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(image)
        return
      }

      if (pathname === '/api/content' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return

        const type = requestUrl.searchParams.get('type') || 'post'
        const search = (requestUrl.searchParams.get('search') || '').trim()
        if (!['post', 'page'].includes(type) || search.length > 120) {
          sendJson(response, 400, { error: 'Choose a valid content type and search term.' })
          return
        }
        if (type === 'page' && String(session.role).toLowerCase() !== 'admin') {
          sendJson(response, 403, { error: 'Only administrators can manage pages.' })
          return
        }
        const includeAll = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        const items = await database.listContent({
          type,
          search,
          ...(!includeAll ? { authorId: session.id } : {}),
        })
        sendJson(response, 200, { items: items.map(publicContent), total: items.length })
        return
      }

      if (pathname === '/api/comments' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return
        const authorId = String(session.role).toLowerCase() === 'admin' ? undefined : session.id
        const comments = await database.listManagedComments(authorId)
        sendJson(response, 200, { comments })
        return
      }

      if (commentPathMatch && request.method === 'PATCH') {
        const session = await requireSession(request, response)
        if (!session) return
        const comment = await database.findCommentById(commentPathMatch[1])
        const canManageAllComments = String(session.role).toLowerCase() === 'admin'
        if (!comment || (!canManageAllComments && comment.author_id !== session.id)) {
          sendJson(response, 404, { error: 'Comment not found.' })
          return
        }
        const body = parseCommentInput(await readJsonBody(request, COMMENT_BODY_LIMIT))
        await database.updateComment(comment.id, body)
        sendJson(response, 200, {
          message: 'Comment updated.',
          comment: await database.findCommentById(comment.id),
        })
        return
      }

      if (commentPathMatch && request.method === 'DELETE') {
        const session = await requireSession(request, response)
        if (!session) return
        const comment = await database.findCommentById(commentPathMatch[1])
        const canManageAllComments = String(session.role).toLowerCase() === 'admin'
        if (!comment || (!canManageAllComments && comment.author_id !== session.id)) {
          sendJson(response, 404, { error: 'Comment not found.' })
          return
        }
        await database.deleteComment(comment.id)
        sendJson(response, 200, { message: 'Comment deleted.' })
        return
      }

      if (pathname === '/api/admin/front-page' && request.method === 'PUT') {
        const session = await requireAdmin(request, response)
        if (!session) return
        const settings = parseFrontPageInput(await readJsonBody(request, FRONT_PAGE_BODY_LIMIT))
        for (const slide of settings.slides) {
          if (slide.imageMediaId && !(await database.findMediaById(slide.imageMediaId))) {
            throw createHttpError(400, 'Select images that exist in the media library.')
          }
        }
        await database.saveFrontPageSettings(settings)
        sendJson(response, 200, { message: 'Front-page settings saved.', settings })
        return
      }

      if (pathname === '/api/content' && request.method === 'POST') {
        const session = await requireSession(request, response)
        if (!session) return

        const values = parseContentInput(await readJsonBody(request, CONTENT_BODY_LIMIT))
        const isAdmin = String(session.role).toLowerCase() === 'admin'
        if (values.type === 'page' && !isAdmin) {
          sendJson(response, 403, { error: 'Only administrators can create pages.' })
          return
        }
        await validatePageParent(database, values)
        const existingCategories = await database.findCategoriesByIds(values.categoryIds)
        if (existingCategories.length !== values.categoryIds.length) {
          sendJson(response, 400, { error: 'One or more selected categories do not exist.' })
          return
        }
        const canUseAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        if (
          values.featuredMediaId &&
          !(await database.findMediaById(
            values.featuredMediaId,
            canUseAllMedia ? undefined : session.id,
          ))
        ) {
          sendJson(response, 400, { error: 'The selected media item does not exist.' })
          return
        }

        const content = { ...values, id: randomUUID(), authorId: session.id }
        try {
          await database.createContent(content)
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, { error: 'A post or page already uses this slug.' })
            return
          }
          throw error
        }
        sendJson(response, 201, {
          message: 'Content created.',
          item: publicContent(await database.findContentById(content.id)),
        })
        return
      }

      if (contentPathMatch && request.method === 'PATCH') {
        const session = await requireSession(request, response)
        if (!session) return

        const contentId = contentPathMatch[1]
        const existing = await database.findContentById(contentId)
        const canEditAll = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        if (!existing || (!canEditAll && existing.author_id !== session.id)) {
          sendJson(response, 404, { error: 'Content not found.' })
          return
        }
        const isAdmin = String(session.role).toLowerCase() === 'admin'
        if (existing.type === 'page' && !isAdmin) {
          sendJson(response, 403, { error: 'Only administrators can manage pages.' })
          return
        }
        const values = parseContentInput(await readJsonBody(request, CONTENT_BODY_LIMIT))
        if (values.type === 'page' && !isAdmin) {
          sendJson(response, 403, { error: 'Only administrators can manage pages.' })
          return
        }
        await validatePageParent(database, values, existing)
        const existingCategories = await database.findCategoriesByIds(values.categoryIds)
        if (existingCategories.length !== values.categoryIds.length) {
          sendJson(response, 400, { error: 'One or more selected categories do not exist.' })
          return
        }
        const canUseAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        if (
          values.featuredMediaId &&
          !(await database.findMediaById(
            values.featuredMediaId,
            canUseAllMedia ? undefined : session.id,
          ))
        ) {
          sendJson(response, 400, { error: 'The selected media item does not exist.' })
          return
        }

        try {
          await database.updateContent({ ...values, id: contentId })
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, { error: 'A post or page already uses this slug.' })
            return
          }
          throw error
        }
        sendJson(response, 200, {
          message: 'Content updated.',
          item: publicContent(await database.findContentById(contentId)),
        })
        return
      }

      if (contentPathMatch && request.method === 'DELETE') {
        const session = await requireSession(request, response)
        if (!session) return

        const contentId = contentPathMatch[1]
        const existing = await database.findContentById(contentId)
        const canEditAll = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        if (!existing || (!canEditAll && existing.author_id !== session.id)) {
          sendJson(response, 404, { error: 'Content not found.' })
          return
        }
        if (existing.type === 'page' && String(session.role).toLowerCase() !== 'admin') {
          sendJson(response, 403, { error: 'Only administrators can manage pages.' })
          return
        }
        await database.deleteContent(contentId)
        sendJson(response, 200, { message: 'Content deleted.' })
        return
      }

      if (pathname === '/api/categories' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return
        const categories = await database.listCategories()
        sendJson(response, 200, { categories })
        return
      }

      if (pathname === '/api/categories' && request.method === 'POST') {
        const session = await requireSession(request, response)
        if (!session) return
        const body = await readJsonBody(request)
        const name = typeof body.name === 'string' ? body.name.trim() : ''
        const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : ''
        if (
          name.length < 1 ||
          name.length > 100 ||
          slug.length > 191 ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
        ) {
          sendJson(response, 400, { error: 'Enter a category name and a valid slug.' })
          return
        }
        const category = { id: randomUUID(), name, slug }
        try {
          await database.createCategory(category)
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, { error: 'A category already uses this slug.' })
            return
          }
          throw error
        }
        sendJson(response, 201, { message: 'Category created.', category })
        return
      }

      if (categoryPathMatch && request.method === 'DELETE') {
        const session = await requireSession(request, response)
        if (!session) return
        await database.deleteCategory(categoryPathMatch[1])
        sendJson(response, 200, { message: 'Category deleted.' })
        return
      }

      if (pathname === '/api/media' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return
        const canManageAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        const media = (await database.listMedia(canManageAllMedia ? undefined : session.id)).map(
          (item) => ({
            id: item.id,
            fileName: item.file_name,
            mimeType: item.mime_type,
            altText: item.alt_text || '',
            title: item.title || item.file_name.replace(/\.[^.]+$/, ''),
            description: item.description ?? item.alt_text ?? '',
            createdAt: item.created_at,
            url: `/api/media/${item.id}/file`,
          }),
        )
        sendJson(response, 200, { media })
        return
      }

      if (pathname === '/api/media' && request.method === 'POST') {
        const session = await requireSession(request, response)
        if (!session) return
        const body = await readJsonBody(request, PROFILE_BODY_LIMIT)
        const image = parseProfilePhoto(body.dataUrl, 'The media file')
        const fileName =
          typeof body.fileName === 'string' ? body.fileName.trim().split(/[\\/]/).pop() : ''
        const altText = typeof body.altText === 'string' ? body.altText.trim() : ''
        const title =
          typeof body.title === 'string' && body.title.trim()
            ? body.title.trim()
            : fileName.replace(/\.[^.]+$/, '')
        const description =
          typeof body.description === 'string' && body.description.trim()
            ? body.description.trim()
            : altText
        if (
          !fileName ||
          fileName.length > 255 ||
          altText.length > 255 ||
          title.length > 255 ||
          description.length > 1000
        ) {
          sendJson(response, 400, {
            error: 'Enter a valid file name, title, description, and alt text.',
          })
          return
        }
        const media = {
          id: randomUUID(),
          authorId: session.id,
          fileName,
          mimeType: image.mimeType,
          data: image.data,
          altText,
          title,
          description,
        }
        await database.createMedia(media)
        sendJson(response, 201, {
          message: 'Media uploaded.',
          media: {
            id: media.id,
            fileName: media.fileName,
            mimeType: media.mimeType,
            altText: media.altText,
            title: media.title,
            description: media.description,
            url: `/api/media/${media.id}/file`,
          },
        })
        return
      }

      if (mediaPathMatch && !mediaPathMatch[2] && request.method === 'PUT') {
        const session = await requireSession(request, response)
        if (!session) return
        const canManageAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        const media = await database.findMediaById(
          mediaPathMatch[1],
          canManageAllMedia ? undefined : session.id,
        )
        if (!media) {
          sendJson(response, 404, { error: 'Media item not found.' })
          return
        }
        const body = await readJsonBody(request, PROFILE_BODY_LIMIT)
        const fileName =
          typeof body.fileName === 'string' ? body.fileName.trim().split(/[\\/]/).pop() : ''
        const title =
          typeof body.title === 'string' && body.title.trim()
            ? body.title.trim()
            : fileName.replace(/\.[^.]+$/, '')
        const description = typeof body.description === 'string' ? body.description.trim() : ''
        if (!fileName || fileName.length > 255 || title.length > 255 || description.length > 1000) {
          sendJson(response, 400, {
            error: 'Enter a valid file name, title, and description.',
          })
          return
        }
        await database.updateMediaMetadata(mediaPathMatch[1], { fileName, title, description })
        sendJson(response, 200, {
          message: 'Media details updated.',
          media: {
            id: mediaPathMatch[1],
            fileName,
            mimeType: media.mime_type,
            altText: media.alt_text || '',
            title,
            description,
            url: `/api/media/${mediaPathMatch[1]}/file`,
          },
        })
        return
      }

      if (mediaPathMatch && mediaPathMatch[2] === '/file' && request.method === 'GET') {
        const session = await requireSession(request, response)
        if (!session) return
        const canManageAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        const media = await database.findMediaById(
          mediaPathMatch[1],
          canManageAllMedia ? undefined : session.id,
        )
        if (!media) {
          sendJson(response, 404, { error: 'Media item not found.' })
          return
        }
        const image = Buffer.from(media.data, 'base64')
        response.writeHead(200, {
          'Cache-Control': 'private, max-age=3600',
          'Content-Length': image.length,
          'Content-Type': media.mime_type,
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(image)
        return
      }

      if (mediaPathMatch && !mediaPathMatch[2] && request.method === 'DELETE') {
        const session = await requireSession(request, response)
        if (!session) return
        const canManageAllMedia = ['admin', 'editor'].includes(String(session.role).toLowerCase())
        const media = await database.findMediaById(
          mediaPathMatch[1],
          canManageAllMedia ? undefined : session.id,
        )
        if (!media) {
          sendJson(response, 404, { error: 'Media item not found.' })
          return
        }
        if (await database.findSiteSettingsMediaById(mediaPathMatch[1])) {
          sendJson(response, 409, {
            error: 'Remove this file from site logo or favicon settings before deleting it.',
          })
          return
        }
        await database.deleteMedia(mediaPathMatch[1])
        sendJson(response, 200, { message: 'Media deleted.' })
        return
      }

      if (pathname === '/api/admin/ip-blacklist' && request.method === 'GET') {
        const admin = await requireAdmin(request, response)
        if (!admin) return
        const blocks = await database.listActiveIpBlocks(getCurrentTime())
        sendJson(response, 200, {
          blocks: blocks.map((block) => ({
            ipAddress: block.ip_address,
            permanent: Boolean(block.is_permanent),
            expiresAt: block.expires_at === null ? null : Number(block.expires_at),
            createdAt: block.created_at,
          })),
        })
        return
      }

      if (adminIpPermanentPathMatch && request.method === 'POST') {
        const admin = await requireAdmin(request, response)
        if (!admin) return
        let ipAddress
        try {
          ipAddress = decodeURIComponent(adminIpPermanentPathMatch[1]).toLowerCase()
        } catch {
          sendJson(response, 400, { error: 'Enter a valid IP address.' })
          return
        }
        if (net.isIP(ipAddress) === 0) {
          sendJson(response, 400, { error: 'Enter a valid IP address.' })
          return
        }
        await database.makeIpBlockPermanent(normalizeIpAddress(ipAddress))
        sendJson(response, 200, { message: 'IP address added to the permanent blacklist.' })
        return
      }

      if (adminIpBlockPathMatch && request.method === 'DELETE') {
        const admin = await requireAdmin(request, response)
        if (!admin) return
        let ipAddress
        try {
          ipAddress = decodeURIComponent(adminIpBlockPathMatch[1]).toLowerCase()
        } catch {
          sendJson(response, 400, { error: 'Enter a valid IP address.' })
          return
        }
        if (net.isIP(ipAddress) === 0) {
          sendJson(response, 400, { error: 'Enter a valid IP address.' })
          return
        }
        await database.deleteIpBlock(normalizeIpAddress(ipAddress))
        sendJson(response, 200, { message: 'IP block removed.' })
        return
      }

      if (pathname === '/api/admin/users' && request.method === 'GET') {
        const admin = await requireAdmin(request, response)
        if (!admin) return

        const pageValue = requestUrl.searchParams.get('page') || '1'
        const page = Number(pageValue)
        if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) {
          sendJson(response, 400, { error: 'Page must be a positive integer.' })
          return
        }

        const pageSize = 25
        const { users, total } = await database.listManagedUsers({
          offset: (page - 1) * pageSize,
          limit: pageSize,
        })
        sendJson(response, 200, {
          users: users.map(managedUser),
          page,
          pageSize,
          total,
        })
        return
      }

      if (adminUserPathMatch && request.method === 'PATCH') {
        const admin = await requireAdmin(request, response)
        if (!admin) return

        const userId = adminUserPathMatch[1]
        const existingUser = await database.findManagedUserById(userId)
        if (!existingUser) {
          sendJson(response, 404, { error: 'User not found.' })
          return
        }

        const body = await readJsonBody(request)
        const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
        const username = normalizeUsername(body.username)
        const email = normalizeEmail(body.email)
        const gender = typeof body.gender === 'string' ? body.gender.trim() : ''
        const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
        const address = typeof body.address === 'string' ? body.address.trim() : ''
        const role = typeof body.role === 'string' ? body.role.trim() : ''
        const active = body.active

        if (
          fullName.length < 1 ||
          fullName.length > 100 ||
          !isValidUsername(username) ||
          !isValidEmail(email) ||
          !['', 'Male', 'Female'].includes(gender) ||
          phoneNumber.length > 30 ||
          address.length > 500 ||
          typeof active !== 'boolean' ||
          !['User', 'Editor', 'Admin'].includes(role)
        ) {
          sendJson(response, 400, { error: 'Enter valid user details, status, and role.' })
          return
        }
        if (userId === admin.id && (!active || role !== 'Admin')) {
          sendJson(response, 409, {
            error: 'You cannot deactivate or remove your own administrator access.',
          })
          return
        }

        try {
          await database.updateManagedUser({
            userId,
            fullName,
            username,
            email,
            gender: gender || null,
            phoneNumber: phoneNumber || null,
            address: address || null,
            active,
            role,
          })
          if (!active) await database.deleteUserSessions(userId)
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, { error: 'That username or email is already in use.' })
            return
          }
          throw error
        }

        const updatedUser = await database.findManagedUserById(userId)
        sendJson(response, 200, {
          message: 'User updated.',
          user: managedUser(updatedUser),
        })
        return
      }

      if (adminUserPathMatch && request.method === 'DELETE') {
        const admin = await requireAdmin(request, response)
        if (!admin) return

        const userId = adminUserPathMatch[1]
        if (userId === admin.id) {
          sendJson(response, 409, { error: 'You cannot delete your own administrator account.' })
          return
        }
        const user = await database.findManagedUserById(userId)
        if (!user) {
          sendJson(response, 404, { error: 'User not found.' })
          return
        }
        await database.deleteManagedUser(userId)
        sendJson(response, 200, { message: 'User deleted.' })
        return
      }

      if (pathname === '/api/auth/google/callback' && request.method === 'GET') {
        if (await checkIpBlock(request, response)) return
        if (!isGoogleOAuthConfigured(googleOAuth)) {
          throw createHttpError(
            503,
            'Google authentication is not configured.',
            'configuration_missing',
          )
        }
        if (requestUrl.searchParams.has('error')) {
          throw createHttpError(401, 'Google authorization was cancelled.', 'authorization_failed')
        }

        const code = requestUrl.searchParams.get('code')
        const state = requestUrl.searchParams.get('state')
        const transaction = verifyGoogleOAuthCookie(
          getCookieValue(request, GOOGLE_OAUTH_COOKIE),
          googleOAuth.clientSecret,
        )
        if (!code || code.length > 2048 || !transaction || transaction.state !== state) {
          throw createHttpError(
            400,
            'Google authorization could not be verified.',
            'authorization_failed',
          )
        }

        const tokenResponse = await fetchImplementation('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: googleOAuth.clientId,
            client_secret: googleOAuth.clientSecret,
            code,
            code_verifier: transaction.codeVerifier,
            grant_type: 'authorization_code',
            redirect_uri: googleOAuth.redirectUri,
          }),
        })
        let tokenResult
        try {
          tokenResult = await tokenResponse.json()
        } catch {
          throw createHttpError(502, 'Google returned an invalid token response.')
        }
        if (!tokenResponse.ok || typeof tokenResult.access_token !== 'string') {
          throw createHttpError(
            401,
            'Google could not verify the authorization code.',
            'authorization_failed',
          )
        }

        const profileResponse = await fetchImplementation(
          'https://openidconnect.googleapis.com/v1/userinfo',
          { headers: { Authorization: `Bearer ${tokenResult.access_token}` } },
        )
        let googleUser
        try {
          googleUser = await profileResponse.json()
        } catch {
          throw createHttpError(502, 'Google returned an invalid profile response.')
        }
        const email = normalizeEmail(googleUser.email)
        if (
          !profileResponse.ok ||
          typeof googleUser.sub !== 'string' ||
          !isValidEmail(email) ||
          googleUser.email_verified !== true
        ) {
          throw createHttpError(
            401,
            'A verified Google email address is required.',
            'authorization_failed',
          )
        }

        let user = await database.findUserByGoogleSub(googleUser.sub)
        if (user && transaction.mode === 'register') {
          throw createHttpError(
            409,
            'An account already exists for this Google email.',
            'account_exists',
          )
        }

        if (!user) {
          const emailUser = await database.findUserByIdentifier(email)
          if (transaction.mode === 'register') {
            if (emailUser) {
              throw createHttpError(
                409,
                'An account already exists for this Google email.',
                'account_exists',
              )
            }

            const googleUsername = `google_${createHash('sha256')
              .update(googleUser.sub)
              .digest('hex')
              .slice(0, 24)}`
            const fullName =
              (typeof googleUser.name === 'string' && googleUser.name.trim()) || email.split('@')[0]
            user = {
              id: randomUUID(),
              name: fullName.slice(0, 100),
              fullName: fullName.slice(0, 100),
              username: googleUsername,
              email,
              googleSub: googleUser.sub,
              gender: null,
              phoneNumber: null,
              address: null,
              passwordHash: await hashPassword(randomBytes(32).toString('base64url')),
              active: true,
              role: 'User',
            }
            try {
              await database.createUser(user)
            } catch (error) {
              if (isDuplicateEntryError(error)) {
                throw createHttpError(
                  409,
                  'An account already exists for this Google email.',
                  'account_exists',
                )
              }
              throw error
            }
          } else if (!emailUser) {
            throw createHttpError(
              401,
              'No account exists for this Google email. Register first.',
              'account_not_found',
            )
          } else if (emailUser.google_sub && emailUser.google_sub !== googleUser.sub) {
            throw createHttpError(
              409,
              'This account is linked to a different Google identity.',
              'identity_conflict',
            )
          } else {
            try {
              await database.updateUserGoogleSub(emailUser.id, googleUser.sub)
            } catch (error) {
              if (isDuplicateEntryError(error)) {
                throw createHttpError(
                  409,
                  'This Google account is already linked to another user.',
                  'identity_conflict',
                )
              }
              throw error
            }
            user = { ...emailUser, google_sub: googleUser.sub }
          }
        }

        if (!user.active) {
          throw createHttpError(
            403,
            'This account is inactive. Contact an administrator.',
            'account_inactive',
          )
        }

        const token = randomBytes(32).toString('base64url')
        await database.deleteExpiredSessions(Date.now())
        await database.createSession({
          tokenHash: hashSessionToken(token),
          userId: user.id,
          expiresAt: Date.now() + REMEMBERED_SESSION_LENGTH,
        })

        response.writeHead(302, {
          'Cache-Control': 'no-store',
          Location: '/dashboard',
          'Set-Cookie': [
            clearGoogleOAuthCookie(secureCookies),
            sessionCookie(token, REMEMBERED_SESSION_LENGTH / 1000, secureCookies),
          ],
        })
        response.end()
        return
      }

      if (pathname === '/api/auth/password' && request.method === 'POST') {
        const token = getSessionToken(request)
        const tokenHash = token ? hashSessionToken(token) : null
        const session = tokenHash ? await database.findSession(tokenHash) : null
        if (!session || Number(session.expires_at) <= Date.now()) {
          if (session) await database.deleteSession(tokenHash)
          sendJson(
            response,
            401,
            { error: 'Authentication required.' },
            { 'Set-Cookie': clearSessionCookie(secureCookies) },
          )
          return
        }

        const body = await readJsonBody(request)
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
        const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
        const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : ''
        if (
          currentPassword.length === 0 ||
          currentPassword.length > 128 ||
          newPassword.length < 8 ||
          newPassword.length > 128 ||
          Buffer.byteLength(newPassword, 'utf8') > 512 ||
          newPassword !== confirmPassword
        ) {
          sendJson(response, 400, {
            error: 'Enter your current password and a matching new password of 8-128 characters.',
          })
          return
        }

        const credentials = await database.findUserPasswordHash(session.id)
        if (!credentials || !(await verifyPassword(currentPassword, credentials.password_hash))) {
          sendJson(response, 401, { error: 'The current password is incorrect.' })
          return
        }
        if (newPassword === currentPassword) {
          sendJson(response, 400, {
            error: 'Choose a new password different from the current one.',
          })
          return
        }

        const passwordHash = await hashPassword(newPassword)
        await database.updateUserPassword(session.id, passwordHash)
        await database.deleteUserSessionsExcept(session.id, tokenHash)
        sendJson(response, 200, {
          message: 'Password updated. Other active sessions have been signed out.',
        })
        return
      }

      if (pathname === '/api/auth/profile' && request.method === 'POST') {
        const token = getSessionToken(request)
        const tokenHash = token ? hashSessionToken(token) : null
        const session = tokenHash ? await database.findSession(tokenHash) : null
        if (!session || Number(session.expires_at) <= Date.now()) {
          if (session) await database.deleteSession(tokenHash)
          sendJson(
            response,
            401,
            { error: 'Authentication required.' },
            { 'Set-Cookie': clearSessionCookie(secureCookies) },
          )
          return
        }

        const body = await readJsonBody(request, PROFILE_BODY_LIMIT)
        const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
        const username = normalizeUsername(body.username)
        const email = normalizeEmail(body.email)
        const gender = typeof body.gender === 'string' ? body.gender.trim() : ''
        const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : ''
        const address = typeof body.address === 'string' ? body.address.trim() : ''
        if (
          fullName.length < 1 ||
          fullName.length > 100 ||
          !isValidUsername(username) ||
          !isValidEmail(email) ||
          !['Male', 'Female'].includes(gender) ||
          phoneNumber.length > 30 ||
          address.length > 500
        ) {
          sendJson(response, 400, {
            error: 'Enter a valid name, username, email, gender, phone number, and address.',
          })
          return
        }

        const photo =
          body.photoDataUrl === undefined || body.photoDataUrl === null
            ? null
            : parseProfilePhoto(body.photoDataUrl)
        try {
          await database.updateUserProfile({
            userId: session.id,
            fullName,
            username,
            email,
            gender,
            phoneNumber: phoneNumber || null,
            address: address || null,
            ...(photo ? { photoData: photo.data, photoMimeType: photo.mimeType } : {}),
          })
        } catch (error) {
          if (isDuplicateEntryError(error)) {
            sendJson(response, 409, { error: 'That username or email is already in use.' })
            return
          }
          throw error
        }

        const updatedSession = await database.findSession(tokenHash)
        sendJson(response, 200, { user: publicUser(updatedSession) })
        return
      }

      if (pathname === '/api/auth/profile/photo' && request.method === 'GET') {
        const token = getSessionToken(request)
        const tokenHash = token ? hashSessionToken(token) : null
        const session = tokenHash ? await database.findSession(tokenHash) : null
        if (!session || Number(session.expires_at) <= Date.now()) {
          if (session) await database.deleteSession(tokenHash)
          sendJson(
            response,
            401,
            { error: 'Authentication required.' },
            { 'Set-Cookie': clearSessionCookie(secureCookies) },
          )
          return
        }

        const photo = await database.findUserProfilePhoto(session.id)
        if (!photo || !photo.profile_photo_data) {
          sendJson(response, 404, { error: 'No profile photo has been uploaded.' })
          return
        }

        const image = Buffer.from(photo.profile_photo_data, 'base64')
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Length': image.length,
          'Content-Type': photo.profile_photo_mime,
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(image)
        return
      }

      if (pathname === '/api/auth/logout' && request.method === 'POST') {
        const token = getSessionToken(request)
        if (token) {
          const tokenHash = hashSessionToken(token)
          const session = await database.findSession(tokenHash)
          if (session && Number(session.expires_at) > Date.now()) {
            await database.deleteUserSessions(session.id)
          } else {
            await database.deleteSession(tokenHash)
          }
        }
        sendJson(
          response,
          200,
          { message: 'Signed out from all devices.' },
          { 'Set-Cookie': clearSessionCookie(secureCookies) },
        )
        return
      }

      const knownPath =
        [
          '/api/health/db',
          '/api/admin/users',
          '/api/admin/ip-blacklist',
          '/api/public/content',
          '/api/content',
          '/api/categories',
          '/api/media',
          '/api/auth/google/start',
          '/api/auth/google/callback',
          '/api/auth/register',
          '/api/auth/login',
          '/api/auth/session',
          '/api/auth/password',
          '/api/auth/profile',
          '/api/auth/profile/photo',
          '/api/auth/logout',
        ].includes(pathname) ||
        Boolean(
          adminUserPathMatch ||
          adminIpBlockPathMatch ||
          adminIpPermanentPathMatch ||
          contentPathMatch ||
          categoryPathMatch ||
          mediaPathMatch ||
          publicContentPathMatch ||
          publicMediaPathMatch,
        )
      sendJson(response, knownPath ? 405 : 404, {
        error: knownPath ? 'Method not allowed.' : 'Not found.',
      })
    } catch (error) {
      const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500
      if (statusCode >= 500) {
        console.error(`API request failed (${request.method} ${pathname || request.url}):`, error)
      }
      if (!response.headersSent) {
        if (pathname === '/api/auth/google/callback' && request.method === 'GET') {
          const googleError =
            error.googleError ||
            (statusCode >= 500
              ? 'server_error'
              : statusCode === 409
                ? 'account_exists'
                : statusCode === 403
                  ? 'account_inactive'
                  : 'authorization_failed')
          response.writeHead(302, {
            'Cache-Control': 'no-store',
            Location: `/authentication/google/callback?error=${googleError}`,
            'Set-Cookie': clearGoogleOAuthCookie(secureCookies),
          })
          response.end()
          return
        }
        sendJson(response, statusCode, {
          error: statusCode >= 500 ? 'The request could not be completed.' : error.message,
        })
      } else {
        response.destroy()
      }
    }
  })

  return server
}

const startServer = async () => {
  const config = getDatabaseConfig()
  const database = createDatabaseClient(config)
  const port = getApiPort()
  const host = process.env.API_HOST || '127.0.0.1'
  const server = createApiServer(database, {
    client: config.client,
    secureCookies: process.env.NODE_ENV === 'production',
  })

  server.on('error', (error) => {
    console.error('Database API server failed:', error)
    process.exitCode = 1
    database.close().catch((closeError) => {
      console.error('Failed to close database pool after API server failure:', closeError)
    })
  })

  server.listen(port, host, () => {
    console.log(`Database API listening on ${host}:${port} (${config.client})`)
  })

  const closeServer = () => {
    server.close(async (error) => {
      if (error) {
        console.error('Failed to close database API server:', error)
        process.exitCode = 1
      }

      try {
        await database.close()
      } catch (closeError) {
        console.error('Failed to close database connection pool:', closeError)
        process.exitCode = 1
      }
    })
  }

  process.once('SIGINT', closeServer)
  process.once('SIGTERM', closeServer)
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Could not start Database API:', error.message)
    process.exitCode = 1
  })
}

module.exports = { createApiServer, startServer }
