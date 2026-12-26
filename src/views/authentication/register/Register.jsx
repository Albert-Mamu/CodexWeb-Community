import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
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
  CFormSelect,
  CFormTextarea,
  CInputGroup,
  CInputGroupText,
  CRow,
  CTooltip,
} from '@coreui/react'
import CIcon from '@coreui/icons-react'
import { apple } from 'src/assets/brand/apple'
import { google } from 'src/assets/brand/google'
import { eye } from 'src/assets/icons/eye'
import { registerAccount } from 'src/utils/auth'
import { startGoogleAuth } from 'src/utils/googleAuth'

const Register = () => {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    try {
      const result = await registerAccount({
        fullName: formData.get('fullName'),
        username: formData.get('username'),
        email: formData.get('email'),
        gender: formData.get('gender'),
        phoneNumber: formData.get('phoneNumber'),
        address: formData.get('address'),
        password: formData.get('password'),
      })
      navigate('/authentication/login', {
        replace: true,
        state: { message: result.message },
      })
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="bg-body-tertiary min-vh-100 d-flex flex-row align-items-center">
      <CContainer>
        <CRow className="justify-content-center">
          <CCol md={8} lg={6} xl={5}>
            <div className="d-flex flex-column gap-4 text-center">
              <div>
                <img src="/codexweb.png" alt="CodexWeb" width={48} height={48} />
              </div>
              <CCard className="p-4">
                <CCardBody className="d-flex flex-column gap-4">
                  <h2 className="h5 text-center mb-0">Create new account</h2>
                  {error && (
                    <CAlert color="danger" className="mb-0" role="alert">
                      {error}
                    </CAlert>
                  )}
                  <CForm className="row gy-3 text-start" onSubmit={handleSubmit}>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="fullName">Full Name</CFormLabel>
                      <CFormInput
                        id="fullName"
                        name="fullName"
                        placeholder="Your full name"
                        autoComplete="name"
                        maxLength={100}
                        required
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="username">Username</CFormLabel>
                      <CFormInput
                        id="username"
                        name="username"
                        placeholder="Choose a username"
                        autoComplete="username"
                        minLength={3}
                        maxLength={32}
                        required
                      />
                      <div className="form-text">
                        Use 3-32 letters, numbers, periods, underscores, or hyphens.
                      </div>
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="email">Email address</CFormLabel>
                      <CFormInput
                        id="email"
                        name="email"
                        type="email"
                        placeholder="your@email.com"
                        autoComplete="email"
                        maxLength={191}
                        required
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="gender">Gender</CFormLabel>
                      <CFormSelect id="gender" name="gender" defaultValue="" required>
                        <option value="" disabled>
                          Select gender
                        </option>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </CFormSelect>
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="phoneNumber">Phone Number</CFormLabel>
                      <CFormInput
                        id="phoneNumber"
                        name="phoneNumber"
                        type="tel"
                        placeholder="Your phone number"
                        autoComplete="tel"
                        maxLength={30}
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="address">Address</CFormLabel>
                      <CFormTextarea
                        id="address"
                        name="address"
                        placeholder="Your address"
                        autoComplete="street-address"
                        rows={3}
                        maxLength={500}
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CFormLabel htmlFor="password">Password</CFormLabel>
                      <CInputGroup>
                        <CFormInput
                          id="password"
                          name="password"
                          type={showPassword ? 'text' : 'password'}
                          placeholder="At least 8 characters"
                          autoComplete="new-password"
                          minLength={8}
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
                        id="acceptTerms"
                        required
                        label={<>I accept the terms and conditions</>}
                      />
                    </CCol>
                    <CCol xs={12}>
                      <CButton
                        color="primary"
                        type="submit"
                        className="w-100"
                        disabled={isSubmitting}
                      >
                        {isSubmitting ? 'Creating account...' : 'Create new account'}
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
                        onClick={() => startGoogleAuth('register')}
                      >
                        <CIcon icon={google} className="me-1" />
                        Register with Google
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
              <div className="text-body-secondary">
                Already have an account? <Link to="/authentication/login">Sign in</Link>
              </div>
            </div>
          </CCol>
        </CRow>
      </CContainer>
    </div>
  )
}

export default Register
