export const startGoogleAuth = (mode = 'login') => {
  if (!['login', 'register'].includes(mode)) {
    throw new Error('Google authentication mode must be login or register.')
  }

  window.location.assign(`/api/auth/google/start?mode=${encodeURIComponent(mode)}`)
}
