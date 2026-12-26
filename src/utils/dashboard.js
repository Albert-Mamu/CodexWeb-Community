export const getDashboardMetrics = async () => {
  let response
  try {
    response = await fetch('/api/dashboard', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
  } catch {
    throw new Error('Unable to reach the dashboard API. Please try again.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error(`The dashboard API returned an unexpected response (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    throw new Error(result.error || 'The dashboard metrics could not be loaded.')
  }
  return result
}
