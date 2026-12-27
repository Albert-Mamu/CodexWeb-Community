const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const { test } = require('node:test')
const { createApiServer } = require('./index')
const { hashPassword } = require('./auth')

const createMemoryDatabase = () => {
  const usersByEmail = new Map()
  const usersByUsername = new Map()
  const sessionsByHash = new Map()
  const contentById = new Map()
  const commentsById = new Map()
  const categoriesById = new Map()
  const mediaById = new Map()
  const loginAttemptsByIp = new Map()
  const ipBlocksByAddress = new Map()
  let frontPageSettings = null
  let siteSettings = null

  return {
    async createUser({
      id,
      name,
      fullName,
      username,
      email,
      googleSub,
      gender,
      phoneNumber,
      address,
      passwordHash,
      active,
      role,
    }) {
      if (
        usersByEmail.has(email) ||
        usersByUsername.has(username) ||
        (googleSub && [...usersByEmail.values()].some((user) => user.google_sub === googleSub))
      ) {
        const error = new Error('Duplicate email')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }
      const user = {
        id,
        name,
        full_name: fullName,
        username,
        email,
        google_sub: googleSub || null,
        gender,
        phone_number: phoneNumber,
        address,
        profile_photo_data: null,
        profile_photo_mime: null,
        password_hash: passwordHash,
        active,
        role,
      }
      usersByEmail.set(email, user)
      usersByUsername.set(username, user)
    },
    async findUserByIdentifier(identifier) {
      return usersByUsername.get(identifier) || usersByEmail.get(identifier) || null
    },
    async listManagedUsers({ offset, limit }) {
      const users = [...usersByEmail.values()]
        .sort(
          (left, right) =>
            left.full_name.localeCompare(right.full_name) || left.id.localeCompare(right.id),
        )
        .slice(offset, offset + limit)
      return { users, total: usersByEmail.size }
    },
    async getDashboardCounts({ authorId, includeUsers = false } = {}) {
      const counts = {
        publishedArticles: [...contentById.values()].filter(
          (item) =>
            item.type === 'post' &&
            item.status === 'published' &&
            (!authorId || item.author_id === authorId),
        ).length,
      }
      if (includeUsers) counts.registeredUsers = usersByEmail.size
      return counts
    },
    async findManagedUserById(userId) {
      return [...usersByEmail.values()].find((user) => user.id === userId) || null
    },
    async updateManagedUser(update) {
      const user = [...usersByEmail.values()].find((item) => item.id === update.userId)
      if (!user) return
      const duplicateUser = [...usersByEmail.values()].find(
        (item) =>
          item.id !== user.id && (item.email === update.email || item.username === update.username),
      )
      if (duplicateUser) {
        const error = new Error('Duplicate email or username')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }

      usersByEmail.delete(user.email)
      usersByUsername.delete(user.username)
      Object.assign(user, {
        name: update.fullName,
        full_name: update.fullName,
        username: update.username,
        email: update.email,
        gender: update.gender,
        phone_number: update.phoneNumber,
        address: update.address,
        active: update.active,
        role: update.role,
      })
      usersByEmail.set(user.email, user)
      usersByUsername.set(user.username, user)
      if (!user.active) {
        for (const [hash, session] of sessionsByHash) {
          if (session.userId === user.id) sessionsByHash.delete(hash)
        }
      }
    },
    async deleteManagedUser(userId) {
      const user = [...usersByEmail.values()].find((item) => item.id === userId)
      if (!user) return
      usersByEmail.delete(user.email)
      usersByUsername.delete(user.username)
      for (const [hash, session] of sessionsByHash) {
        if (session.userId === userId) sessionsByHash.delete(hash)
      }
    },
    async findUserByGoogleSub(googleSub) {
      return [...usersByEmail.values()].find((user) => user.google_sub === googleSub) || null
    },
    async updateUserGoogleSub(userId, googleSub) {
      const user = [...usersByEmail.values()].find((item) => item.id === userId)
      if (user) user.google_sub = googleSub
    },
    async createSession(session) {
      sessionsByHash.set(session.tokenHash, session)
    },
    async findSession(tokenHash) {
      const session = sessionsByHash.get(tokenHash)
      if (!session) return null
      const user = [...usersByEmail.values()].find((item) => item.id === session.userId)
      return user
        ? {
            ...user,
            expires_at: session.expiresAt,
            has_photo: user.profile_photo_data ? 1 : 0,
          }
        : null
    },
    async findUserProfilePhoto(userId) {
      return [...usersByEmail.values()].find((user) => user.id === userId) || null
    },
    async updateUserProfile(profile) {
      const user = [...usersByEmail.values()].find((item) => item.id === profile.userId)
      if (!user) return
      const duplicateUser = [...usersByEmail.values()].find(
        (item) =>
          item.id !== user.id &&
          (item.email === profile.email || item.username === profile.username),
      )
      if (duplicateUser) {
        const error = new Error('Duplicate email or username')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }

      usersByEmail.delete(user.email)
      usersByUsername.delete(user.username)
      Object.assign(user, {
        name: profile.fullName,
        full_name: profile.fullName,
        username: profile.username,
        email: profile.email,
        gender: profile.gender,
        phone_number: profile.phoneNumber,
        address: profile.address,
      })
      if (profile.photoData !== undefined) {
        user.profile_photo_data = profile.photoData
        user.profile_photo_mime = profile.photoMimeType
      }
      usersByEmail.set(user.email, user)
      usersByUsername.set(user.username, user)
    },
    async findUserPasswordHash(userId) {
      const user = [...usersByEmail.values()].find((item) => item.id === userId)
      return user ? { password_hash: user.password_hash } : null
    },
    async updateUserPassword(userId, passwordHash) {
      const user = [...usersByEmail.values()].find((item) => item.id === userId)
      if (user) user.password_hash = passwordHash
    },
    async deleteSession(tokenHash) {
      sessionsByHash.delete(tokenHash)
    },
    async deleteUserSessionsExcept(userId, tokenHash) {
      for (const [hash, session] of sessionsByHash) {
        if (session.userId === userId && hash !== tokenHash) sessionsByHash.delete(hash)
      }
    },
    async deleteUserSessions(userId) {
      for (const [hash, session] of sessionsByHash) {
        if (session.userId === userId) sessionsByHash.delete(hash)
      }
    },
    async listContent({ type, search, authorId, publishedOnly }) {
      return [...contentById.values()]
        .filter(
          (item) =>
            item.type === type &&
            (!publishedOnly || item.status === 'published') &&
            (!authorId || item.author_id === authorId) &&
            (!search ||
              `${item.title} ${item.slug} ${item.body}`
                .toLowerCase()
                .includes(search.toLowerCase())),
        )
        .map((item) => ({ ...item, category_ids: [...item.category_ids] }))
    },
    async findPublishedContentBySlug(type, slug) {
      const item = [...contentById.values()].find(
        (entry) => entry.type === type && entry.slug === slug && entry.status === 'published',
      )
      if (!item) return null
      const author = [...usersByEmail.values()].find((user) => user.id === item.author_id)
      return {
        ...item,
        author_name: author?.full_name || '',
        category_ids: [...item.category_ids],
      }
    },
    async findPublicMediaById(mediaId) {
      const isPublishedFeaturedMedia = [...contentById.values()].some(
        (item) => item.status === 'published' && item.featured_media_id === mediaId,
      )
      return isPublishedFeaturedMedia ? mediaById.get(mediaId) || null : null
    },
    async findContentById(contentId) {
      const item = contentById.get(contentId)
      return item ? { ...item, category_ids: [...item.category_ids] } : null
    },
    async createContent(content) {
      if (
        [...contentById.values()].some(
          (item) => item.type === content.type && item.slug === content.slug,
        )
      ) {
        const error = new Error('Duplicate content slug')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }
      contentById.set(content.id, {
        ...content,
        author_id: content.authorId,
        seo_title: content.seoTitle,
        seo_description: content.seoDescription,
        featured_media_id: content.featuredMediaId,
        parent_id: content.parentId || null,
        menu_location: content.menuLocation || 'header',
        published_at: content.status === 'published' ? new Date().toISOString() : null,
        category_ids: [...content.categoryIds],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
    },
    async updateContent(content) {
      if (
        [...contentById.values()].some(
          (item) =>
            item.id !== content.id && item.type === content.type && item.slug === content.slug,
        )
      ) {
        const error = new Error('Duplicate content slug')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }
      const existing = contentById.get(content.id)
      if (!existing) return
      const wasPublished = existing.status === 'published'
      Object.assign(existing, {
        ...content,
        seo_title: content.seoTitle,
        seo_description: content.seoDescription,
        featured_media_id: content.featuredMediaId,
        parent_id: content.parentId || null,
        menu_location: content.menuLocation || 'header',
        published_at:
          content.status !== 'published'
            ? null
            : wasPublished
              ? existing.published_at
              : new Date().toISOString(),
        category_ids: [...content.categoryIds],
        updated_at: new Date().toISOString(),
      })
    },
    async deleteContent(contentId) {
      contentById.delete(contentId)
      for (const item of contentById.values()) {
        if (item.parent_id === contentId) item.parent_id = null
      }
      for (const [commentId, comment] of commentsById) {
        if (comment.post_id === contentId) commentsById.delete(commentId)
      }
    },
    async hasChildPages(parentId) {
      return [...contentById.values()].some(
        (item) => item.type === 'page' && item.parent_id === parentId,
      )
    },
    async listPublicComments(postId) {
      return [...commentsById.values()]
        .filter((comment) => comment.post_id === postId)
        .sort(
          (left, right) =>
            left.created_at.localeCompare(right.created_at) || left.id.localeCompare(right.id),
        )
        .map(({ id, body, author_name, created_at, updated_at }) => ({
          id,
          body,
          author_name,
          created_at,
          updated_at,
        }))
    },
    async listManagedComments(authorId) {
      return [...commentsById.values()]
        .filter((comment) => !authorId || comment.author_id === authorId)
        .map((comment) => {
          const post = contentById.get(comment.post_id)
          return {
            ...comment,
            post_title: post.title,
            post_slug: post.slug,
          }
        })
    },
    async findCommentById(commentId) {
      const comment = commentsById.get(commentId)
      if (!comment) return null
      const post = contentById.get(comment.post_id)
      return { ...comment, post_title: post.title, post_slug: post.slug }
    },
    async createComment(comment) {
      const now = new Date().toISOString()
      commentsById.set(comment.id, {
        ...comment,
        post_id: comment.postId,
        author_id: comment.authorId,
        author_name: comment.authorName,
        created_at: now,
        updated_at: now,
      })
    },
    async updateComment(commentId, body) {
      const comment = commentsById.get(commentId)
      if (comment) {
        comment.body = body
        comment.updated_at = new Date().toISOString()
      }
    },
    async deleteComment(commentId) {
      commentsById.delete(commentId)
    },
    async listCategories() {
      return [...categoriesById.values()]
    },
    async findCategoriesByIds(ids) {
      return ids.filter((id) => categoriesById.has(id)).map((id) => ({ id }))
    },
    async createCategory(category) {
      if ([...categoriesById.values()].some((item) => item.slug === category.slug)) {
        const error = new Error('Duplicate category slug')
        error.code = 'ER_DUP_ENTRY'
        throw error
      }
      categoriesById.set(category.id, category)
    },
    async deleteCategory(categoryId) {
      categoriesById.delete(categoryId)
      for (const item of contentById.values()) {
        item.category_ids = item.category_ids.filter((id) => id !== categoryId)
      }
    },
    async listMedia(authorId) {
      return [...mediaById.values()]
        .map(({ data, ...item }) => item)
        .filter((item) => !authorId || item.author_id === authorId)
    },
    async findMediaById(mediaId, authorId) {
      const item = mediaById.get(mediaId)
      return item && (!authorId || item.author_id === authorId) ? item : null
    },
    async getFrontPageSettings() {
      return frontPageSettings
    },
    async saveFrontPageSettings(settings) {
      frontPageSettings = { ...settings }
    },
    async getSiteSettings() {
      return siteSettings
    },
    async findSiteSettingsMediaById(mediaId) {
      if (siteSettings?.logoMediaId !== mediaId && siteSettings?.faviconMediaId !== mediaId) {
        return null
      }
      return mediaById.get(mediaId) || null
    },
    async saveSiteSettings(settings) {
      siteSettings = { ...settings }
    },
    async findFrontPageMediaById(mediaId) {
      if (!frontPageSettings?.slides?.some((slide) => slide.imageMediaId === mediaId)) return null
      return mediaById.get(mediaId) || null
    },
    async createMedia(media) {
      mediaById.set(media.id, {
        id: media.id,
        author_id: media.authorId,
        file_name: media.fileName,
        mime_type: media.mimeType,
        data: media.data,
        alt_text: media.altText,
        title: media.title,
        description: media.description,
      })
    },
    async updateMediaMetadata(mediaId, metadata) {
      const item = mediaById.get(mediaId)
      if (item) {
        item.file_name = metadata.fileName
        item.title = metadata.title
        item.description = metadata.description
      }
    },
    async deleteMedia(mediaId) {
      mediaById.delete(mediaId)
      for (const item of contentById.values()) {
        if (item.featured_media_id === mediaId) item.featured_media_id = null
      }
    },
    async deleteExpiredSessions(now) {
      for (const [hash, session] of sessionsByHash) {
        if (session.expiresAt <= now) sessionsByHash.delete(hash)
      }
    },
    async findActiveIpBlock(ipAddress, now) {
      const block = ipBlocksByAddress.get(ipAddress)
      return block && (block.is_permanent || block.expires_at > now) ? block : null
    },
    async listActiveIpBlocks(now) {
      return [...ipBlocksByAddress.values()].filter(
        (block) => block.is_permanent || block.expires_at > now,
      )
    },
    async recordFailedLoginAttempt({ ipAddress, now, windowMs }) {
      const attempt = loginAttemptsByIp.get(ipAddress)
      if (!attempt || attempt.window_started_at <= now - windowMs) {
        loginAttemptsByIp.set(ipAddress, { failed_attempts: 1, window_started_at: now })
        return 1
      }
      attempt.failed_attempts += 1
      return attempt.failed_attempts
    },
    async clearLoginAttempts(ipAddress) {
      loginAttemptsByIp.delete(ipAddress)
    },
    async createTemporaryIpBlock({ ipAddress, expiresAt }) {
      const current = ipBlocksByAddress.get(ipAddress)
      if (current?.is_permanent) return
      ipBlocksByAddress.set(ipAddress, {
        ip_address: ipAddress,
        is_permanent: false,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      })
    },
    async makeIpBlockPermanent(ipAddress) {
      const current = ipBlocksByAddress.get(ipAddress)
      ipBlocksByAddress.set(ipAddress, {
        ip_address: ipAddress,
        is_permanent: true,
        expires_at: null,
        created_at: current?.created_at || new Date().toISOString(),
      })
    },
    async deleteIpBlock(ipAddress) {
      ipBlocksByAddress.delete(ipAddress)
      loginAttemptsByIp.delete(ipAddress)
    },
  }
}

test('database schema initializes once on the first API access', async (context) => {
  const database = createMemoryDatabase()
  let initializeCalls = 0
  database.initialize = async () => {
    initializeCalls += 1
  }
  database.ping = async () => {}

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  assert.equal(initializeCalls, 0)
  const responses = await Promise.all([
    fetch(`${baseUrl}/api/health/db`),
    fetch(`${baseUrl}/api/health/db`),
  ])
  assert.ok(responses.every((response) => response.status === 200))
  assert.equal(initializeCalls, 1)
})

test('post comments are public to read and restricted to their author or an admin to manage', async (context) => {
  const database = createMemoryDatabase()
  const addUser = async (id, role = 'User') =>
    database.createUser({
      id,
      name: id,
      fullName: id,
      username: id,
      email: `${id}@example.com`,
      passwordHash: 'not-used-in-this-test',
      active: true,
      role,
    })
  await addUser('comment-admin', 'Admin')
  await addUser('comment-user')
  await addUser('comment-other')
  await addUser('comment-post-owner')

  const post = {
    authorId: 'comment-post-owner',
    title: 'Commentable post',
    slug: 'commentable-post',
    body: '',
    seoTitle: '',
    seoDescription: '',
    categoryIds: [],
    featuredMediaId: null,
    type: 'post',
  }
  await database.createContent({
    ...post,
    id: 'commentable-published-post',
    status: 'published',
  })
  await database.createContent({
    ...post,
    id: 'commentable-draft-post',
    slug: 'draft-post',
    status: 'draft',
  })

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const adminCookie = await createSessionCookie('comment-admin')
  const userCookie = await createSessionCookie('comment-user')
  const otherCookie = await createSessionCookie('comment-other')
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  const publicCommentsPath = '/api/public/posts/commentable-post/comments'
  assert.equal((await request(publicCommentsPath)).status, 200)
  assert.equal((await request('/api/comments')).status, 401)
  assert.equal((await request('/api/public/posts/draft-post/comments')).status, 404)
  assert.equal(
    (await request(publicCommentsPath, { method: 'POST', body: { body: 'No login' } })).status,
    401,
  )
  assert.equal(
    (
      await request(publicCommentsPath, {
        method: 'POST',
        body: { body: '   ' },
        cookie: userCookie,
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await request(publicCommentsPath, {
        method: 'POST',
        body: { body: 'x'.repeat(5001) },
        cookie: userCookie,
      })
    ).status,
    400,
  )

  const firstCreate = await request(publicCommentsPath, {
    method: 'POST',
    body: { body: '  First comment  ' },
    cookie: userCookie,
  })
  assert.equal(firstCreate.status, 201)
  const firstComment = (await firstCreate.json()).comment
  assert.equal(firstComment.body, 'First comment')
  assert.equal('author_id' in firstComment, false)

  const secondCreate = await request(publicCommentsPath, {
    method: 'POST',
    body: { body: 'Second user comment' },
    cookie: otherCookie,
  })
  assert.equal(secondCreate.status, 201)
  const secondComment = (await secondCreate.json()).comment
  const publicResult = await (await request(publicCommentsPath)).json()
  assert.equal(publicResult.comments.length, 2)
  assert.equal('author_id' in publicResult.comments[0], false)

  const userCommentsResponse = await request('/api/comments', { cookie: userCookie })
  assert.equal(userCommentsResponse.status, 200)
  assert.deepEqual(
    (await userCommentsResponse.json()).comments.map((comment) => comment.id),
    [firstComment.id],
  )
  assert.equal(
    (
      await request(`/api/comments/${secondComment.id}`, {
        method: 'PATCH',
        body: { body: 'Unauthorized edit' },
        cookie: userCookie,
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await request(`/api/comments/${secondComment.id}`, {
        method: 'DELETE',
        cookie: userCookie,
      })
    ).status,
    404,
  )

  const userEdit = await request(`/api/comments/${firstComment.id}`, {
    method: 'PATCH',
    body: { body: 'My updated comment' },
    cookie: userCookie,
  })
  assert.equal(userEdit.status, 200)
  assert.equal((await userEdit.json()).comment.body, 'My updated comment')

  const adminCommentsResponse = await request('/api/comments', { cookie: adminCookie })
  assert.equal(adminCommentsResponse.status, 200)
  assert.equal((await adminCommentsResponse.json()).comments.length, 2)
  assert.equal(
    (
      await request(`/api/comments/${secondComment.id}`, {
        method: 'PATCH',
        body: { body: 'Admin edited this comment' },
        cookie: adminCookie,
      })
    ).status,
    200,
  )
  assert.equal(
    (
      await request(`/api/comments/${secondComment.id}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
    ).status,
    200,
  )
  assert.equal((await (await request(publicCommentsPath)).json()).comments.length, 1)
})

test('dashboard shows owned post counts to users and all metrics to admins', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'dashboard-admin',
    name: 'Dashboard Admin',
    fullName: 'Dashboard Admin',
    username: 'dashboard-admin',
    email: 'dashboard-admin@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'Admin',
  })
  await database.createUser({
    id: 'dashboard-user',
    name: 'Dashboard User',
    fullName: 'Dashboard User',
    username: 'dashboard-user',
    email: 'dashboard-user@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'User',
  })
  const content = {
    authorId: 'dashboard-admin',
    title: 'Published article',
    slug: 'published-article',
    body: '',
    seoTitle: '',
    seoDescription: '',
    categoryIds: [],
    featuredMediaId: null,
  }
  await database.createContent({
    ...content,
    id: 'published-dashboard-article',
    type: 'post',
    status: 'published',
  })
  await database.createContent({
    ...content,
    id: 'draft-dashboard-article',
    title: 'Draft article',
    slug: 'draft-article',
    type: 'post',
    status: 'draft',
  })
  await database.createContent({
    ...content,
    id: 'published-dashboard-page',
    title: 'Published page',
    slug: 'published-page',
    type: 'page',
    status: 'published',
  })
  await database.createContent({
    ...content,
    id: 'published-dashboard-user-article',
    authorId: 'dashboard-user',
    title: 'User published article',
    slug: 'user-published-article',
    type: 'post',
    status: 'published',
  })

  const systemMetrics = {
    memory: { totalBytes: 1000, usedBytes: 600, availableBytes: 400 },
    disk: { totalBytes: 5000, usedBytes: 2000, availableBytes: 3000 },
  }
  const server = createApiServer(database, {
    client: 'mysql',
    getSystemMetrics: async () => systemMetrics,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const adminCookie = await createSessionCookie('dashboard-admin')
  const userCookie = await createSessionCookie('dashboard-user')

  assert.equal((await fetch(`${baseUrl}/api/dashboard`)).status, 401)

  const userResponse = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Cookie: userCookie },
  })
  assert.equal(userResponse.status, 200)
  const userResult = await userResponse.json()
  assert.deepEqual(userResult.counts, { publishedArticles: 1 })
  assert.equal('system' in userResult, false)
  assert.equal('registeredUsers' in userResult.counts, false)

  const response = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Cookie: adminCookie },
  })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.deepEqual(result.counts, { publishedArticles: 2, registeredUsers: 2 })
  assert.deepEqual(result.system, systemMetrics)
})

test('front-page settings are admin-managed and only the selected image is public', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'front-page-admin',
    name: 'Front Page Admin',
    fullName: 'Front Page Admin',
    username: 'front-page-admin',
    email: 'front-page-admin@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'Admin',
  })
  await database.createUser({
    id: 'front-page-user',
    name: 'Front Page User',
    fullName: 'Front Page User',
    username: 'front-page-user',
    email: 'front-page-user@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'User',
  })

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const adminCookie = await createSessionCookie('front-page-admin')
  const userCookie = await createSessionCookie('front-page-user')
  const settings = {
    slides: [
      {
        eyebrow: 'Welcome',
        title: 'A clean front page',
        description: 'Manage the headline from the admin workspace.',
        imageMediaId: null,
        imageAlt: '',
      },
      {
        eyebrow: 'Problem',
        title: 'A clearer workspace',
        description: 'Bring the work together.',
        imageMediaId: null,
        imageAlt: '',
      },
      {
        eyebrow: 'Product',
        title: 'Meet CodexWeb',
        description: 'Explore a more organized workspace.',
        imageMediaId: null,
        imageAlt: '',
      },
      {
        eyebrow: 'Features',
        title: 'Tools for your team',
        description: 'Find the tools you need.',
        imageMediaId: null,
        imageAlt: '',
      },
      {
        eyebrow: 'Get started',
        title: 'Explore the workspace',
        description: 'Sign in or create an account.',
        imageMediaId: null,
        imageAlt: '',
      },
    ],
  }
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  const defaults = await request('/api/public/front-page')
  assert.equal(defaults.status, 200)
  const defaultSettings = (await defaults.json()).settings
  assert.equal(defaultSettings.slides.length, 5)
  assert.equal(defaultSettings.slides[0].title, 'CodexWeb is here. Your workspace, finally clear.')
  assert.equal(
    (await request('/api/admin/front-page', { method: 'PUT', body: settings })).status,
    401,
  )
  assert.equal(
    (
      await request('/api/admin/front-page', {
        method: 'PUT',
        body: settings,
        cookie: userCookie,
      })
    ).status,
    403,
  )

  const uploadResponse = await request('/api/media', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      fileName: 'front-page.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      altText: 'Front page image',
    },
  })
  assert.equal(uploadResponse.status, 201)
  const { media } = await uploadResponse.json()
  const savedSettings = {
    slides: settings.slides.map((slide, index) =>
      index === 3 ? { ...slide, imageMediaId: media.id, imageAlt: 'Homepage illustration' } : slide,
    ),
  }
  assert.equal(
    (
      await request('/api/admin/front-page', {
        method: 'PUT',
        body: savedSettings,
        cookie: adminCookie,
      })
    ).status,
    200,
  )

  const publicSettings = await request('/api/public/front-page')
  const savedSlides = (await publicSettings.json()).settings.slides
  assert.equal(savedSlides[3].imageMediaId, media.id)
  assert.equal(savedSlides[4].title, 'Explore the workspace')
  const publicImage = await request(`/api/public/front-page/media/${media.id}`)
  assert.equal(publicImage.status, 200)
  assert.equal(publicImage.headers.get('content-type'), 'image/png')
  assert.equal((await publicImage.arrayBuffer()).byteLength, 8)
  assert.equal((await request('/api/public/front-page/media/not-selected')).status, 404)
  assert.equal(
    (
      await request('/api/admin/front-page', {
        method: 'PUT',
        body: {
          slides: settings.slides.map((slide, index) =>
            index === 0 ? { ...slide, title: '' } : slide,
          ),
        },
        cookie: adminCookie,
      })
    ).status,
    400,
  )
})

test('site settings are public to read, admin-only to save, and reject server directives', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'site-settings-admin',
    name: 'Site Settings Admin',
    fullName: 'Site Settings Admin',
    username: 'site-settings-admin',
    email: 'site-settings-admin@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'Admin',
  })
  await database.createUser({
    id: 'site-settings-user',
    name: 'Site Settings User',
    fullName: 'Site Settings User',
    username: 'site-settings-user',
    email: 'site-settings-user@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'User',
  })

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const adminCookie = await createSessionCookie('site-settings-admin')
  const userCookie = await createSessionCookie('site-settings-user')
  const settings = {
    siteName: '  Example Site  ',
    tagline: 'A clear tagline',
    footerText: '© Example Site',
    footerBackgroundColor: '#17152f',
    seoTitle: 'Example Site | Home',
    seoDescription: 'An example site description.',
    allowSearchIndexing: false,
    logoMediaId: null,
    faviconMediaId: null,
  }
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  const defaultsResponse = await request('/api/public/site-settings')
  assert.equal(defaultsResponse.status, 200)
  assert.equal((await defaultsResponse.json()).settings.siteName, 'CodexWeb')
  assert.equal(
    (await request('/api/admin/site-settings', { method: 'PUT', body: settings })).status,
    401,
  )
  assert.equal(
    (
      await request('/api/admin/site-settings', {
        method: 'PUT',
        body: settings,
        cookie: userCookie,
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await request('/api/admin/site-settings', {
        method: 'PUT',
        body: { ...settings, htaccess: 'RewriteRule .* /admin' },
        cookie: adminCookie,
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await request('/api/admin/site-settings', {
        method: 'PUT',
        body: { ...settings, footerBackgroundColor: 'url(javascript:alert(1))' },
        cookie: adminCookie,
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await request('/api/admin/site-settings', {
        method: 'PUT',
        body: { ...settings, logoMediaId: 'missing-media' },
        cookie: adminCookie,
      })
    ).status,
    400,
  )
  const uploadResponse = await request('/api/media', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      fileName: 'site-logo.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      altText: 'Site logo',
    },
  })
  assert.equal(uploadResponse.status, 201)
  const { media } = await uploadResponse.json()
  const savedSettings = { ...settings, logoMediaId: media.id }
  const saveResponse = await request('/api/admin/site-settings', {
    method: 'PUT',
    body: savedSettings,
    cookie: adminCookie,
  })
  assert.equal(saveResponse.status, 200)
  assert.equal((await saveResponse.json()).settings.siteName, 'Example Site')
  const publicSettings = await request('/api/public/site-settings')
  assert.deepEqual((await publicSettings.json()).settings, {
    ...savedSettings,
    siteName: 'Example Site',
  })
  assert.equal(
    (
      await request(`/api/media/${media.id}`, {
        method: 'DELETE',
        cookie: adminCookie,
      })
    ).status,
    409,
  )
  const publicLogo = await request(`/api/public/site-settings/media/${media.id}`)
  assert.equal(publicLogo.status, 200)
  assert.equal(publicLogo.headers.get('content-type'), 'image/png')
  assert.equal((await publicLogo.arrayBuffer()).byteLength, 8)
  assert.equal((await request('/api/public/site-settings/media/unselected-media')).status, 404)
})

test('registration, login, persisted session, and logout use the database API', async (context) => {
  const database = createMemoryDatabase()
  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`
  const post = (path, body, headers = {}) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })

  const invalidRegistration = await post('/api/auth/register', {
    fullName: 'Test User',
    username: 'test-user',
    email: 'user@example.com',
    gender: 'Female',
    password: 'short',
  })
  assert.equal(invalidRegistration.status, 400)

  const invalidGenderRegistration = await post('/api/auth/register', {
    fullName: 'Test User',
    username: 'test-user',
    email: 'user@example.com',
    gender: 'Non-binary',
    password: 'correct horse battery',
  })
  assert.equal(invalidGenderRegistration.status, 400)

  const registration = await post('/api/auth/register', {
    fullName: '  Test User  ',
    username: 'Test-User',
    email: 'USER@example.com',
    gender: 'Female',
    phoneNumber: '+62 812-3456-7890',
    address: 'Example Street',
    password: 'correct horse battery',
    active: false,
    role: 'Admin',
  })
  assert.equal(registration.status, 201)
  const registeredAccount = await registration.json()
  assert.equal(registeredAccount.user.fullName, 'Test User')
  assert.equal(registeredAccount.user.username, 'test-user')
  assert.equal(registeredAccount.user.email, 'user@example.com')
  assert.equal(registeredAccount.user.gender, 'Female')
  assert.equal(registeredAccount.user.phoneNumber, '+62 812-3456-7890')
  assert.equal(registeredAccount.user.address, 'Example Street')
  assert.equal(registeredAccount.user.active, true)
  assert.equal(registeredAccount.user.role, 'User')
  assert.equal('password_hash' in registeredAccount.user, false)
  const storedUser = await database.findUserByIdentifier('test-user')
  assert.match(storedUser.password_hash, /^scrypt\$16384\$/)
  assert.notEqual(storedUser.password_hash, 'correct horse battery')

  const duplicateRegistration = await post('/api/auth/register', {
    fullName: 'Another User',
    username: 'test-user',
    email: 'another@example.com',
    gender: 'Female',
    password: 'correct horse battery',
  })
  assert.equal(duplicateRegistration.status, 409)

  const invalidLogin = await post('/api/auth/login', {
    identifier: 'test-user',
    password: 'wrong password',
  })
  assert.equal(invalidLogin.status, 401)

  const login = await post('/api/auth/login', {
    identifier: 'Test-User',
    password: 'correct horse battery',
    remember: true,
  })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie')
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(cookie, /Max-Age=2592000/)
  const sessionCookie = cookie.split(';', 1)[0]

  const session = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: sessionCookie },
  })
  assert.equal(session.status, 200)
  assert.equal((await session.json()).user.email, 'user@example.com')

  const profileFields = {
    fullName: 'Updated Test User',
    username: 'test-user',
    email: 'user@example.com',
    gender: 'Female',
    phoneNumber: '+62 812-3456-7890',
    address: 'Updated address',
  }
  const invalidPhotoUpdate = await post(
    '/api/auth/profile',
    { ...profileFields, photoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { Cookie: sessionCookie },
  )
  assert.equal(invalidPhotoUpdate.status, 400)

  const profileUpdate = await post(
    '/api/auth/profile',
    { ...profileFields, photoDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
    { Cookie: sessionCookie },
  )
  assert.equal(profileUpdate.status, 200)
  const updatedUser = (await profileUpdate.json()).user
  assert.equal(updatedUser.fullName, 'Updated Test User')
  assert.equal(updatedUser.address, 'Updated address')
  assert.match(updatedUser.photoUrl, /^\/api\/auth\/profile\/photo\?v=/)

  const profilePhoto = await fetch(`${baseUrl}${updatedUser.photoUrl}`, {
    headers: { Cookie: sessionCookie },
  })
  assert.equal(profilePhoto.status, 200)
  assert.equal(profilePhoto.headers.get('content-type'), 'image/png')
  assert.equal((await profilePhoto.arrayBuffer()).byteLength, 8)

  const secondLogin = await post('/api/auth/login', {
    identifier: 'test-user',
    password: 'correct horse battery',
  })
  assert.equal(secondLogin.status, 200)
  const secondSessionCookie = secondLogin.headers.get('set-cookie').split(';', 1)[0]
  const secondSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: secondSessionCookie },
  })
  assert.equal(secondSession.status, 200)

  const otherRegistration = await post('/api/auth/register', {
    fullName: 'Other User',
    username: 'other-user',
    email: 'other@example.com',
    gender: 'Male',
    password: 'correct horse battery',
  })
  assert.equal(otherRegistration.status, 201)
  const otherLogin = await post('/api/auth/login', {
    identifier: 'other-user',
    password: 'correct horse battery',
  })
  assert.equal(otherLogin.status, 200)
  const otherSessionCookie = otherLogin.headers.get('set-cookie').split(';', 1)[0]

  const incorrectCurrentPassword = await post(
    '/api/auth/password',
    {
      currentPassword: 'wrong password',
      newPassword: 'new correct password',
      confirmPassword: 'new correct password',
    },
    { Cookie: sessionCookie },
  )
  assert.equal(incorrectCurrentPassword.status, 401)

  const passwordUpdate = await post(
    '/api/auth/password',
    {
      currentPassword: 'correct horse battery',
      newPassword: 'new correct password',
      confirmPassword: 'new correct password',
    },
    { Cookie: sessionCookie },
  )
  assert.equal(passwordUpdate.status, 200)
  assert.match((await passwordUpdate.json()).message, /Other active sessions/)
  const currentSessionAfterPasswordChange = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: sessionCookie },
  })
  assert.equal(currentSessionAfterPasswordChange.status, 200)

  const logout = await post('/api/auth/logout', {}, { Cookie: sessionCookie })
  assert.equal(logout.status, 200)
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await logout.json()).message, 'Signed out from all devices.')

  const expiredSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: sessionCookie },
  })
  assert.equal(expiredSession.status, 401)
  const revokedSecondSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: secondSessionCookie },
  })
  assert.equal(revokedSecondSession.status, 401)
  const otherSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: otherSessionCookie },
  })
  assert.equal(otherSession.status, 200)

  const emailLogin = await post('/api/auth/login', {
    identifier: 'USER@example.com',
    password: 'correct horse battery',
  })
  assert.equal(emailLogin.status, 401)

  const updatedPasswordLogin = await post('/api/auth/login', {
    identifier: 'USER@example.com',
    password: 'new correct password',
  })
  assert.equal(updatedPasswordLogin.status, 200)
})

test('five failed login attempts block the IP for an hour and admins manage its blacklist', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'login-target',
    name: 'Login Target',
    fullName: 'Login Target',
    username: 'login-target',
    email: 'login-target@example.com',
    passwordHash: await hashPassword('correct password'),
    active: true,
    role: 'User',
  })
  await database.createUser({
    id: 'ip-admin',
    name: 'IP Admin',
    fullName: 'IP Admin',
    username: 'ip-admin',
    email: 'ip-admin@example.com',
    passwordHash: 'unused',
    active: true,
    role: 'Admin',
  })
  await database.createUser({
    id: 'ip-user',
    name: 'IP User',
    fullName: 'IP User',
    username: 'ip-user',
    email: 'ip-user@example.com',
    passwordHash: 'unused',
    active: true,
    role: 'User',
  })

  const adminToken = randomBytes(32).toString('base64url')
  await database.createSession({
    tokenHash: createHash('sha256').update(adminToken).digest('hex'),
    userId: 'ip-admin',
    expiresAt: Date.now() + 60 * 60 * 1000,
  })
  const userToken = randomBytes(32).toString('base64url')
  await database.createSession({
    tokenHash: createHash('sha256').update(userToken).digest('hex'),
    userId: 'ip-user',
    expiresAt: Date.now() + 60 * 60 * 1000,
  })

  let now = Date.now()
  const server = createApiServer(database, {
    client: 'mysql',
    getCurrentTime: () => now,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const postLogin = (password) =>
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'login-target', password }),
    })
  const adminHeaders = { Cookie: `codexweb_session=${adminToken}` }
  const userHeaders = { Cookie: `codexweb_session=${userToken}` }

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await postLogin('wrong password')
    assert.equal(response.status, attempt === 5 ? 429 : 401)
  }
  const blockedLogin = await postLogin('correct password')
  assert.equal(blockedLogin.status, 429)
  assert.equal(blockedLogin.headers.get('retry-after'), '3600')
  assert.equal((await fetch(`${baseUrl}/api/admin/ip-blacklist`)).status, 401)
  assert.equal(
    (
      await fetch(`${baseUrl}/api/admin/ip-blacklist`, {
        headers: userHeaders,
      })
    ).status,
    403,
  )

  const temporaryList = await fetch(`${baseUrl}/api/admin/ip-blacklist`, {
    headers: adminHeaders,
  })
  assert.equal(temporaryList.status, 200)
  assert.deepEqual(
    (await temporaryList.json()).blocks.map((block) => block.permanent),
    [false],
  )

  const removeTemporary = await fetch(`${baseUrl}/api/admin/ip-blacklist/127.0.0.1`, {
    method: 'DELETE',
    headers: adminHeaders,
  })
  assert.equal(removeTemporary.status, 200)
  assert.equal((await postLogin('correct password')).status, 200)

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await postLogin('wrong password')
    assert.equal(response.status, attempt === 5 ? 429 : 401)
  }
  const promote = await fetch(`${baseUrl}/api/admin/ip-blacklist/127.0.0.1/permanent`, {
    method: 'POST',
    headers: adminHeaders,
  })
  assert.equal(promote.status, 200)
  const permanentLogin = await postLogin('correct password')
  assert.equal(permanentLogin.status, 429)
  assert.equal(permanentLogin.headers.get('retry-after'), null)

  const remove = await fetch(`${baseUrl}/api/admin/ip-blacklist/127.0.0.1`, {
    method: 'DELETE',
    headers: adminHeaders,
  })
  assert.equal(remove.status, 200)

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await postLogin('wrong password')
    assert.equal(response.status, attempt === 5 ? 429 : 401)
  }
  now += 60 * 60 * 1000
  const afterExpiry = await postLogin('correct password')
  assert.equal(afterExpiry.status, 200)
})

test('users manage posts while admins manage pages and their hierarchy', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'content-admin',
    name: 'Content Admin',
    fullName: 'Content Admin',
    username: 'content-admin',
    email: 'content-admin@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'Admin',
  })
  await database.createUser({
    id: 'content-author',
    name: 'Content Author',
    fullName: 'Content Author',
    username: 'content-author',
    email: 'content-author@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'User',
  })
  await database.createUser({
    id: 'other-author',
    name: 'Other Author',
    fullName: 'Other Author',
    username: 'other-author',
    email: 'other-author@example.com',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'User',
  })

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const authorCookie = await createSessionCookie('content-author')
  const otherCookie = await createSessionCookie('other-author')
  const adminCookie = await createSessionCookie('content-admin')
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  assert.equal((await request('/api/content?type=post')).status, 401)

  const categoryResponse = await request('/api/categories', {
    method: 'POST',
    cookie: authorCookie,
    body: { name: 'News', slug: 'news' },
  })
  assert.equal(categoryResponse.status, 201)
  const category = (await categoryResponse.json()).category
  assert.equal((await request('/api/categories', { cookie: authorCookie })).status, 200)

  const uploadResponse = await request('/api/media', {
    method: 'POST',
    cookie: authorCookie,
    body: {
      fileName: 'C:\\uploads\\cover.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      altText: 'Cover image',
      title: 'Cover photo',
      description: 'Photo used as the article cover.',
    },
  })
  assert.equal(uploadResponse.status, 201)
  const media = (await uploadResponse.json()).media
  assert.equal(media.fileName, 'cover.png')
  assert.equal(media.title, 'Cover photo')
  assert.equal(media.description, 'Photo used as the article cover.')
  const listedMedia = (await (await request('/api/media', { cookie: authorCookie })).json()).media
  assert.equal(listedMedia.length, 1, JSON.stringify(listedMedia))
  assert.equal(listedMedia[0].title, media.title)
  assert.equal(listedMedia[0].description, media.description)
  assert.equal(listedMedia[0].url, media.url)
  const updatedMediaResponse = await request(`/api/media/${media.id}`, {
    method: 'PUT',
    cookie: authorCookie,
    body: {
      fileName: 'updated-cover.png',
      title: 'Updated cover title',
      description: 'Updated cover description.',
    },
  })
  assert.equal(updatedMediaResponse.status, 200)
  const updatedMedia = (await updatedMediaResponse.json()).media
  assert.equal(updatedMedia.fileName, 'updated-cover.png')
  assert.equal(updatedMedia.title, 'Updated cover title')
  assert.equal(updatedMedia.description, 'Updated cover description.')
  assert.equal(updatedMedia.url, media.url)
  const clearDescriptionResponse = await request(`/api/media/${media.id}`, {
    method: 'PUT',
    cookie: authorCookie,
    body: {
      fileName: updatedMedia.fileName,
      title: updatedMedia.title,
      description: '',
    },
  })
  assert.equal(clearDescriptionResponse.status, 200)
  const clearedDescriptionResponseList = await request('/api/media', { cookie: authorCookie })
  const clearedDescriptionList = (await clearedDescriptionResponseList.json()).media
  assert.equal(clearedDescriptionList[0].description, '')
  const defaultMetadataUpload = await request('/api/media', {
    method: 'POST',
    cookie: authorCookie,
    body: {
      fileName: 'thumbnail.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      altText: 'Thumbnail alt text',
    },
  })
  assert.equal(defaultMetadataUpload.status, 201)
  const defaultMetadataMedia = (await defaultMetadataUpload.json()).media
  assert.equal(defaultMetadataMedia.title, 'thumbnail')
  assert.equal(defaultMetadataMedia.description, 'Thumbnail alt text')
  const imageResponse = await request(media.url, { cookie: authorCookie })
  assert.equal(imageResponse.status, 200)
  assert.equal(imageResponse.headers.get('content-type'), 'image/png')

  const invalidCategory = await request('/api/content', {
    method: 'POST',
    cookie: authorCookie,
    body: {
      type: 'post',
      title: 'Invalid category article',
      slug: 'invalid-category-article',
      body: '',
      status: 'draft',
      categoryIds: ['missing-category'],
    },
  })
  assert.equal(invalidCategory.status, 400)

  const createResponse = await request('/api/content', {
    method: 'POST',
    cookie: authorCookie,
    body: {
      type: 'post',
      title: 'First article',
      slug: 'first-article',
      body: `<p>Article body</p><img src="/api/media/${media.id}/file">`,
      status: 'draft',
      seoTitle: 'Search title',
      seoDescription: 'Search description',
      categoryIds: [category.id],
      featuredMediaId: media.id,
    },
  })
  assert.equal(createResponse.status, 201)
  const article = (await createResponse.json()).item
  assert.equal(article.status, 'draft')
  assert.equal(article.seoTitle, 'Search title')
  assert.deepEqual(article.categoryIds, [category.id])

  const otherAuthorList = await request('/api/content?type=post', { cookie: otherCookie })
  assert.equal((await otherAuthorList.json()).total, 0)
  assert.equal(
    (await (await request('/api/media', { cookie: otherCookie })).json()).media.length,
    0,
  )
  assert.equal((await request(media.url, { cookie: otherCookie })).status, 404)
  assert.equal(
    (
      await request(`/api/media/${media.id}`, {
        method: 'PUT',
        cookie: otherCookie,
        body: {
          fileName: 'unauthorized.png',
          title: 'Unauthorized',
          description: 'Should not update',
        },
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await request(`/api/media/${media.id}`, {
        method: 'DELETE',
        cookie: otherCookie,
      })
    ).status,
    404,
  )
  const foreignMedia = await request('/api/content', {
    method: 'POST',
    cookie: otherCookie,
    body: {
      type: 'post',
      title: 'Foreign image',
      slug: 'foreign-image',
      body: '',
      status: 'draft',
      categoryIds: [],
      featuredMediaId: media.id,
    },
  })
  assert.equal(foreignMedia.status, 400)
  const hiddenDraft = await request('/api/public/content?type=post')
  assert.equal((await hiddenDraft.json()).total, 0)
  assert.equal((await request('/api/public/content/post/first-article')).status, 404)
  assert.equal((await request(`/api/public/media/${media.id}/file`)).status, 404)
  const forbiddenEdit = await request(`/api/content/${article.id}`, {
    method: 'PATCH',
    cookie: otherCookie,
    body: {
      type: 'post',
      title: 'Changed article',
      slug: 'changed-article',
      body: '',
      status: 'published',
      categoryIds: [],
    },
  })
  assert.equal(forbiddenEdit.status, 404)

  const publishResponse = await request(`/api/content/${article.id}`, {
    method: 'PATCH',
    cookie: authorCookie,
    body: {
      type: 'post',
      title: 'First article',
      slug: 'first-article',
      body: `<p>Updated article body</p><img src="/api/media/${media.id}/file">`,
      status: 'published',
      seoTitle: 'Updated SEO title',
      seoDescription: 'Updated description',
      categoryIds: [category.id],
      featuredMediaId: media.id,
    },
  })
  assert.equal(publishResponse.status, 200)
  const publishedItem = (await publishResponse.json()).item
  assert.equal(publishedItem.status, 'published')
  assert.ok(publishedItem.publishedAt)
  const originalPublishedAt = publishedItem.publishedAt
  const republishResponse = await request(`/api/content/${article.id}`, {
    method: 'PATCH',
    cookie: authorCookie,
    body: {
      type: 'post',
      title: 'First article',
      slug: 'first-article',
      body: `<p>Updated article body</p><img src="/api/media/${media.id}/file">`,
      status: 'published',
      seoTitle: 'Updated SEO title',
      seoDescription: 'Updated description',
      categoryIds: [category.id],
      featuredMediaId: media.id,
    },
  })
  assert.equal(republishResponse.status, 200)
  assert.equal((await republishResponse.json()).item.publishedAt, originalPublishedAt)
  const publicPosts = await request('/api/public/content?type=post')
  assert.equal((await publicPosts.json()).total, 1)
  const publicArticle = await request('/api/public/content/post/first-article')
  assert.equal(publicArticle.status, 200)
  const publicArticleContent = (await publicArticle.json()).item
  assert.equal(publicArticleContent.seoDescription, 'Updated description')
  assert.equal(publicArticleContent.authorName, 'Content Author')
  assert.match(publicArticleContent.body, /\/api\/public\/media\/[A-Za-z0-9-]+\/file/)
  assert.equal((await request(`/api/public/media/${media.id}/file`)).status, 200)

  const deniedPage = await request('/api/content', {
    method: 'POST',
    cookie: authorCookie,
    body: {
      type: 'page',
      title: 'About',
      slug: 'about',
      body: 'About this site',
      status: 'published',
      categoryIds: [],
    },
  })
  assert.equal(deniedPage.status, 403)
  assert.equal((await request('/api/content?type=page', { cookie: authorCookie })).status, 403)

  const invalidMenuLocation = await request('/api/content', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      type: 'page',
      title: 'Invalid menu location',
      slug: 'invalid-menu-location',
      body: '',
      status: 'draft',
      categoryIds: [],
      menuLocation: 'sidebar',
    },
  })
  assert.equal(invalidMenuLocation.status, 400)

  const createMainPage = await request('/api/content', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      type: 'page',
      title: 'About',
      slug: 'about',
      body: 'About this site',
      status: 'published',
      categoryIds: [],
    },
  })
  assert.equal(createMainPage.status, 201)
  const mainPage = (await createMainPage.json()).item
  assert.equal(mainPage.parentId, null)
  assert.equal(mainPage.menuLocation, 'header')
  assert.ok(mainPage.publishedAt)

  const createSubpage = await request('/api/content', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      type: 'page',
      title: 'Our Team',
      slug: 'our-team',
      body: 'Meet our team',
      status: 'published',
      categoryIds: [],
      parentId: mainPage.id,
      menuLocation: 'footer',
    },
  })
  assert.equal(createSubpage.status, 201)
  const subpage = (await createSubpage.json()).item
  assert.equal(subpage.parentId, mainPage.id)
  assert.equal(subpage.menuLocation, 'footer')
  assert.ok(subpage.publishedAt)

  const invalidNestedPage = await request('/api/content', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      type: 'page',
      title: 'Nested too deeply',
      slug: 'nested-too-deeply',
      body: '',
      status: 'draft',
      categoryIds: [],
      parentId: subpage.id,
    },
  })
  assert.equal(invalidNestedPage.status, 400)

  const pageItems = await request('/api/content?type=page&search=about', {
    cookie: adminCookie,
  })
  assert.equal((await pageItems.json()).total, 1)
  const publicPages = await request('/api/public/content?type=page')
  assert.equal((await publicPages.json()).total, 2)
  const publicMainPage = await request('/api/public/content/page/about')
  assert.equal(publicMainPage.status, 200)
  assert.equal((await publicMainPage.json()).item.authorName, 'Content Admin')
  const publicSubpage = await request('/api/public/content/page/our-team')
  const publicSubpageContent = (await publicSubpage.json()).item
  assert.equal(publicSubpageContent.parentId, mainPage.id)
  assert.equal(publicSubpageContent.menuLocation, 'footer')

  await database.deleteContent(mainPage.id)
  assert.equal((await database.findContentById(subpage.id)).parent_id, null)

  const deleteResponse = await request(`/api/content/${article.id}`, {
    method: 'DELETE',
    cookie: authorCookie,
  })
  assert.equal(deleteResponse.status, 200)
  assert.equal((await request(`/api/public/media/${media.id}/file`)).status, 404)
  const deleteMediaResponse = await request(`/api/media/${media.id}`, {
    method: 'DELETE',
    cookie: authorCookie,
  })
  assert.equal(deleteMediaResponse.status, 200)
  assert.equal((await request(media.url, { cookie: authorCookie })).status, 404)
  assert.equal(
    (
      await request(`/api/categories/${category.id}`, {
        method: 'DELETE',
        cookie: authorCookie,
      })
    ).status,
    200,
  )
})

test('admin user management enforces roles and paginates 25 users', async (context) => {
  const database = createMemoryDatabase()
  await database.createUser({
    id: 'admin-account',
    name: 'Admin Account',
    fullName: 'Admin Account',
    username: 'admin-account',
    email: 'admin@example.com',
    gender: 'Female',
    passwordHash: 'not-used-in-this-test',
    active: true,
    role: 'Admin',
  })
  for (let index = 1; index <= 26; index += 1) {
    const userId = `user-${String(index).padStart(2, '0')}`
    await database.createUser({
      id: userId,
      name: `Test User ${index}`,
      fullName: `Test User ${String(index).padStart(2, '0')}`,
      username: userId,
      email: `${userId}@example.com`,
      gender: 'Male',
      passwordHash: 'not-used-in-this-test',
      active: true,
      role: 'User',
    })
  }

  const server = createApiServer(database, { client: 'mysql' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`
  const createSessionCookie = async (userId) => {
    const token = randomBytes(32).toString('base64url')
    await database.createSession({
      tokenHash: createHash('sha256').update(token).digest('hex'),
      userId,
      expiresAt: Date.now() + 60_000,
    })
    return `codexweb_session=${token}`
  }
  const adminCookie = await createSessionCookie('admin-account')
  const userCookie = await createSessionCookie('user-01')
  const request = (path, { method = 'GET', body, cookie } = {}) =>
    fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  assert.equal((await request('/api/admin/users')).status, 401)
  assert.equal((await request('/api/admin/users', { cookie: userCookie })).status, 403)

  const firstPage = await request('/api/admin/users?page=1', { cookie: adminCookie })
  assert.equal(firstPage.status, 200)
  const firstPageResult = await firstPage.json()
  assert.equal(firstPageResult.pageSize, 25)
  assert.equal(firstPageResult.total, 27)
  assert.equal(firstPageResult.users.length, 25)
  assert.equal('password_hash' in firstPageResult.users[0], false)

  const secondPage = await request('/api/admin/users?page=2', { cookie: adminCookie })
  assert.equal((await secondPage.json()).users.length, 2)

  const editResponse = await request('/api/admin/users/user-01', {
    method: 'PATCH',
    cookie: adminCookie,
    body: {
      fullName: 'Updated User',
      username: 'user-01',
      email: 'user-01@example.com',
      gender: 'Female',
      phoneNumber: '+62 812',
      address: 'Updated address',
      active: false,
      role: 'Editor',
    },
  })
  assert.equal(editResponse.status, 200)
  const editedUser = (await editResponse.json()).user
  assert.equal(editedUser.fullName, 'Updated User')
  assert.equal(editedUser.active, false)
  assert.equal(editedUser.role, 'Editor')
  assert.equal(
    (
      await request('/api/auth/session', {
        cookie: userCookie,
      })
    ).status,
    401,
  )

  const blockedSelfDelete = await request('/api/admin/users/admin-account', {
    method: 'DELETE',
    cookie: adminCookie,
  })
  assert.equal(blockedSelfDelete.status, 409)

  const deleteResponse = await request('/api/admin/users/user-02', {
    method: 'DELETE',
    cookie: adminCookie,
  })
  assert.equal(deleteResponse.status, 200)
  assert.equal(await database.findManagedUserById('user-02'), null)
})

test('Google OAuth registers and logs in verified Google accounts', async (context) => {
  const database = createMemoryDatabase()
  let googleProfile = {
    sub: 'google-sub-123',
    email: 'google-user@example.com',
    email_verified: true,
    name: 'Google User',
  }
  const fetchImplementation = async (url, options = {}) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      const requestBody = new URLSearchParams(options.body)
      assert.equal(requestBody.get('client_id'), 'test-google-client')
      assert.equal(requestBody.get('client_secret'), 'test-google-secret')
      assert.equal(
        requestBody.get('redirect_uri'),
        'http://localhost:3000/api/auth/google/callback',
      )
      assert.ok(requestBody.get('code_verifier'))
      return { ok: true, json: async () => ({ access_token: 'google-access-token' }) }
    }

    assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo')
    assert.equal(options.headers.Authorization, 'Bearer google-access-token')
    return { ok: true, json: async () => googleProfile }
  }
  const server = createApiServer(database, {
    client: 'mysql',
    googleOAuth: {
      clientId: 'test-google-client',
      clientSecret: 'test-google-secret',
      redirectUri: 'http://localhost:3000/api/auth/google/callback',
    },
    fetchImplementation,
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))

  const address = server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`
  const beginOAuth = async (mode) => {
    const response = await fetch(`${baseUrl}/api/auth/google/start?mode=${mode}`, {
      redirect: 'manual',
    })
    assert.equal(response.status, 302)
    const authorizationUrl = new URL(response.headers.get('location'))
    assert.equal(authorizationUrl.origin, 'https://accounts.google.com')
    assert.equal(authorizationUrl.searchParams.get('client_id'), 'test-google-client')
    assert.equal(authorizationUrl.searchParams.get('code_challenge_method'), 'S256')
    return {
      cookie: response.headers.get('set-cookie').split(';', 1)[0],
      state: authorizationUrl.searchParams.get('state'),
    }
  }
  const finishOAuth = (transaction, code) =>
    fetch(
      `${baseUrl}/api/auth/google/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(transaction.state)}`,
      {
        headers: { Cookie: transaction.cookie },
        redirect: 'manual',
      },
    )

  const invalidStateTransaction = await beginOAuth('register')
  const invalidStateResponse = await fetch(
    `${baseUrl}/api/auth/google/callback?code=bad-code&state=invalid`,
    {
      headers: { Cookie: invalidStateTransaction.cookie },
      redirect: 'manual',
    },
  )
  assert.match(invalidStateResponse.headers.get('location'), /error=authorization_failed/)

  const registrationTransaction = await beginOAuth('register')
  const registration = await finishOAuth(registrationTransaction, 'register-code')
  assert.equal(registration.status, 302)
  assert.equal(registration.headers.get('location'), '/dashboard')
  assert.match(registration.headers.get('set-cookie'), /Max-Age=2592000/)
  const registrationCookie = registration.headers
    .get('set-cookie')
    .match(/codexweb_session=[A-Za-z0-9_-]{43}/)[0]
  const registeredSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: registrationCookie },
  })
  assert.equal(registeredSession.status, 200)
  const registeredUser = (await registeredSession.json()).user
  assert.equal(registeredUser.email, 'google-user@example.com')
  assert.equal(registeredUser.fullName, 'Google User')
  assert.equal(registeredUser.role, 'User')
  assert.match(
    (await database.findUserByIdentifier(registeredUser.email)).password_hash,
    /^scrypt\$/,
  )
  assert.equal((await database.findUserByGoogleSub('google-sub-123')).id, registeredUser.id)

  const loginTransaction = await beginOAuth('login')
  const login = await finishOAuth(loginTransaction, 'login-code')
  assert.equal(login.status, 302)
  assert.match(login.headers.get('set-cookie'), /Max-Age=2592000/)
  const loginCookie = login.headers.get('set-cookie').match(/codexweb_session=[A-Za-z0-9_-]{43}/)[0]
  const loggedInSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: loginCookie },
  })
  assert.equal((await loggedInSession.json()).user.id, registeredUser.id)

  await database.createUser({
    id: 'existing-local-user',
    name: 'Existing Local User',
    fullName: 'Existing Local User',
    username: 'existing-local-user',
    email: 'existing-local@example.com',
    gender: 'Female',
    phoneNumber: null,
    address: null,
    passwordHash: 'scrypt$16384$8$1$test$hash',
    active: true,
    role: 'User',
  })
  googleProfile = {
    sub: 'google-sub-for-local-user',
    email: 'existing-local@example.com',
    email_verified: true,
    name: 'Existing Local User',
  }
  const linkedLogin = await finishOAuth(await beginOAuth('login'), 'link-code')
  assert.equal(linkedLogin.status, 302)
  assert.equal(
    (await database.findUserByGoogleSub('google-sub-for-local-user')).id,
    'existing-local-user',
  )

  googleProfile = {
    sub: 'google-sub-123',
    email: 'google-user@example.com',
    email_verified: true,
    name: 'Google User',
  }
  const duplicateRegistration = await finishOAuth(await beginOAuth('register'), 'duplicate-code')
  assert.match(duplicateRegistration.headers.get('location'), /error=account_exists/)

  googleProfile = {
    sub: 'unverified-google-sub',
    email: 'unverified@example.com',
    email_verified: false,
    name: 'Unverified User',
  }
  const unverifiedLogin = await finishOAuth(await beginOAuth('register'), 'unverified-code')
  assert.match(unverifiedLogin.headers.get('location'), /error=authorization_failed/)
})
