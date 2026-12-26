const parseJsonResponse = async (response) => {
  try {
    return await response.json()
  } catch {
    throw new Error(
      `The user management API returned an unexpected response (HTTP ${response.status}).`,
    )
  }
}

const request = async (path, options = {}) => {
  let response
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
    })
  } catch {
    throw new Error('Unable to reach the user management API. Please try again.')
  }

  const result = await parseJsonResponse(response)
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.')
  return result
}

export const getManagedUsers = (page) => request(`/api/admin/users?page=${page}`)

export const updateManagedUser = (userId, user) =>
  request(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user),
  })

export const deleteManagedUser = (userId) =>
  request(`/api/admin/users/${encodeURIComponent(userId)}`, { method: 'DELETE' })
