const parseJsonResponse = async (response) => {
  try {
    return await response.json()
  } catch {
    throw new Error(
      `The IP blacklist API returned an unexpected response (HTTP ${response.status}).`,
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
    throw new Error('Unable to reach the IP blacklist API. Please try again.')
  }

  const result = await parseJsonResponse(response)
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.')
  return result
}

export const getIpBlacklist = () => request('/api/admin/ip-blacklist')

export const makeIpPermanent = (ipAddress) =>
  request(`/api/admin/ip-blacklist/${encodeURIComponent(ipAddress)}/permanent`, {
    method: 'POST',
  })

export const removeIpBlock = (ipAddress) =>
  request(`/api/admin/ip-blacklist/${encodeURIComponent(ipAddress)}`, { method: 'DELETE' })
