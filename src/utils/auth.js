const parseJsonResponse = async (response) => {
  try {
    return await response.json()
  } catch {
    throw new Error(
      `The authentication API returned an unexpected response (HTTP ${response.status}). Restart the API server and try again.`,
    )
  }
}

const postJson = async (path, body) => {
  let response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Unable to reach the authentication server. Please try again.')
  }

  const result = await parseJsonResponse(response)

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        'Authentication API endpoint not found. Restart the API server and try again.',
      )
    }
    throw new Error(result.error || 'The request could not be completed.')
  }

  return result
}

export const registerAccount = (account) => postJson('/api/auth/register', account)

export const loginAccount = (credentials) => postJson('/api/auth/login', credentials)

export const logoutAccount = () => postJson('/api/auth/logout', {})

export const getCurrentUser = async () => {
  let response
  try {
    response = await fetch('/api/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new Error('Unable to reach the authentication server. Please try again.')
  }

  const result = await parseJsonResponse(response)

  if (response.status === 401) return { user: null }
  if (!response.ok) {
    throw new Error(result.error || 'The request could not be completed.')
  }

  return result
}

export const saveUserProfile = (profile) => postJson('/api/auth/profile', profile)

export const changeAccountPassword = (passwords) => postJson('/api/auth/password', passwords)
