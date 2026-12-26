import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CAlert, CButton, CCard, CCardBody, CCol, CContainer, CRow } from '@coreui/react'

const GOOGLE_ERRORS = {
  account_exists: {
    color: 'danger',
    message: 'Akun dengan email Google ini sudah ada. Silakan pilih Login with Google.',
  },
  account_inactive: {
    color: 'danger',
    message: 'Akun ini tidak aktif. Hubungi administrator.',
  },
  account_not_found: {
    color: 'warning',
    message: 'Akun belum terdaftar. Silakan pilih Register with Google.',
  },
  authorization_failed: {
    color: 'danger',
    message: 'Otorisasi Google dibatalkan atau tidak dapat diverifikasi. Silakan coba lagi.',
  },
  configuration_missing: {
    color: 'warning',
    message:
      'Google Sign-In belum dikonfigurasi. Isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan GOOGLE_REDIRECT_URI di .env, lalu restart aplikasi.',
  },
  identity_conflict: {
    color: 'danger',
    message: 'Akun ini sudah terhubung ke identitas Google yang berbeda.',
  },
  server_error: {
    color: 'danger',
    message: 'Login Google gagal diproses oleh server. Silakan coba lagi.',
  },
}

const GoogleCallback = () => {
  const { search } = useLocation()
  const error = new URLSearchParams(search).get('error')
  const status = GOOGLE_ERRORS[error] || {
    color: 'danger',
    message: 'Respons Google tidak ditemukan. Silakan mulai login atau register kembali.',
  }

  return (
    <div className="bg-body-tertiary min-vh-100 d-flex flex-row align-items-center">
      <CContainer>
        <CRow className="justify-content-center">
          <CCol md={8} lg={6} xl={5}>
            <CCard className="p-4">
              <CCardBody className="d-flex flex-column gap-3 text-center">
                <h1 className="h4 mb-0">Google Authentication</h1>
                <CAlert color={status.color} className="mb-0">
                  {status.message}
                </CAlert>
                <CButton
                  as={Link}
                  to={
                    error === 'account_not_found'
                      ? '/authentication/register'
                      : '/authentication/login'
                  }
                  color="primary"
                  className="mt-2"
                >
                  {error === 'account_not_found' ? 'Ke Register' : 'Kembali ke Login'}
                </CButton>
              </CCardBody>
            </CCard>
          </CCol>
        </CRow>
      </CContainer>
    </div>
  )
}

export default GoogleCallback
