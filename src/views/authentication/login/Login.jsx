import React, { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  CAlert,
  CButton,
  CCard,
  CCardBody,
  CCol,
  CContainer,
  CForm,
  CFormCheck,
  CFormInput,
  CFormLabel,
  CInputGroup,
  CInputGroupText,
  CRow,
  CSpinner,
  CTooltip,
} from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { apple } from 'src/assets/brand/apple'
import { google } from 'src/assets/brand/google'
import { eye } from 'src/assets/icons/eye'
import { getCurrentUser, loginAccount } from 'src/utils/auth'
import { startGoogleAuth } from 'src/utils/googleAuth'

const Login = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    let isMounted = true
    getCurrentUser()
      .then(({ user }) => {
        if (isMounted && user) navigate('/dashboard', { replace: true })
      })
      .catch((sessionError) => {
        if (isMounted) setError(sessionError.message)
      })
      .finally(() => {
        if (isMounted) setIsCheckingSession(false)
      })

    return () => {
      isMounted = false
    }
  }, [navigate])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    try {
      await loginAccount({
        identifier: formData.get('identifier'),
        password: formData.get('password'),
        remember: formData.get('remember') === 'on',
      })
      navigate('/dashboard', { replace: true })
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isCheckingSession) {
    return (
      <div className="bg-body-tertiary min-vh-100 d-flex align-items-center justify-content-center">
        <CSpinner color="primary" />
      </div>
    )
  }

  return (
    <div className="bg-body-tertiary min-vh-100 d-flex flex-row align-items-center">
      <CContainer>
        <CRow className="justify-content-center">
          <CCol md={8} lg={6} xl={5}>
            <div className="d-flex flex-column gap-4">
              <div className="text-center">
                <img src="/codexweb.png" alt="CodexWeb" width={48} height={48} />
              </div>
              <CCard className="p-4">
                <CCardBody className="d-flex flex-column gap-4">
                  <h2 className="h5 text-center mb-0">Login to your account</h2>
                  {location.state?.message && (
                    <CAlert color="success" className="mb-0" role="status">
                      {location.state.message}
                    </CAlert>
                  )}
                  {error && (
                    <CAlert color="danger" className="mb-0" role="alert">
                      {error}
                    </CAlert>
                  )}
                  <CForm className="row gy-3" onSubmit={handleSubmit}>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="identifier">Username or email</CFormLabel>
                      <CFormInput
                        id="identifier"
                        name="identifier"
                        type="text"
                        placeholder="Username or email"
                        autoComplete="username"
                        maxLength={191}
                        required
                      />
                    </CCol>
                    <CCol xs={12}>
                      <div className="d-flex justify-content-between">
                        <CFormLabel htmlFor="password">Password</CFormLabel>
                        <Link to="/authentication/reset-password">I forgot password</Link>
                      </div>
                      <CInputGroup>
                        <CFormInput
                          id="password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Your password"
                          autoComplete="current-password"
                          maxLength={128}
                          required
                        />
                        <CInputGroupText>
                          <CTooltip content={showPassword ? 'Hide password' : 'Show password'}>
                            <CButton
                              type="button"
                              color="link"
                              className="p-0 link-secondary"
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              onClick={() => setShowPassword((visible) => !visible)}
                            >
                              <CIcon icon={eye} size="sm" />
                            </CButton>
                          </CTooltip>
                        </CInputGroupText>
                      </CInputGroup>
                    </CCol>
                    <CCol xs={12}>
                      <CFormCheck
                        id="rememberMe"
                        name="remember"
                        label="Remember me on this device"
                        defaultChecked
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CButton
                        color="primary"
                        type="submit"
                        className="w-100"
                        disabled={isSubmitting}
                      >
                        {isSubmitting ? 'Signing in...' : 'Sign in'}
                      </CButton>
                    </CCol>
                  </CForm>
                  <div className="position-relative">
                    <hr />
                    <div className="position-absolute top-50 start-50 translate-middle bg-body px-2 text-body-tertiary text-uppercase small">
                      or
                    </div>
                  </div>
                  <CRow>
                    <CCol>
                      <CButton
                        type="button"
                        variant="outline"
                        className="w-100"
                        onClick={() => startGoogleAuth('login')}
                      >
                        <CIcon icon={google} className="me-1" />
                        Login with Google
                      </CButton>
                    </CCol>
                    <CCol>
                      <CButton type="button" variant="outline" className="w-100">
                        <CIcon icon={apple} className="me-1" />
                        Login with Apple
                      </CButton>
                    </CCol>
                  </CRow>
                </CCardBody>
              </CCard>
              <div className="text-center text-body-secondary">
                Need an account? <Link to="/authentication/register">Sign up</Link>
              </div>
            </div>
          </CCol>
        </CRow>
      </CContainer>
    </div>
  )
}

export default Login
