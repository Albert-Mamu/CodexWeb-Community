import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CAlert,
  CAvatar,
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CForm,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CRow,
  CSpinner,
} from '@coreui/react'
import { useAuth } from '../../context/AuthContext'
import { changeAccountPassword, saveUserProfile } from '../../utils/auth'
import defaultAvatar from '../../assets/images/avatars/8.jpg'

const getProfileValues = (user) => ({
  fullName: user.fullName || '',
  username: user.username || '',
  email: user.email || '',
  gender: user.gender || '',
  phoneNumber: user.phoneNumber || '',
  address: user.address || '',
})

const MAX_PHOTO_SIZE = 3 * 1024 * 1024
const ALLOWED_PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const EMPTY_PASSWORDS = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
}

const Profile = () => {
  const navigate = useNavigate()
  const { user, setUser, isLoading, loadError, refreshUser } = useAuth()
  const [profile, setProfile] = useState(null)
  const [photoDataUrl, setPhotoDataUrl] = useState('')
  const [photoPreview, setPhotoPreview] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [passwords, setPasswords] = useState(EMPTY_PASSWORDS)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false)

  useEffect(() => {
    if (!isLoading && !loadError && !user) {
      navigate('/authentication/login', {
        replace: true,
        state: { message: 'Please sign in to view your profile.' },
      })
    }
  }, [isLoading, loadError, user, navigate])

  const handleProfileChange = (event) => {
    const { name, value } = event.target
    setProfile((currentProfile) => ({
      ...(currentProfile || getProfileValues(user)),
      [name]: value,
    }))
    setError('')
    setSuccess('')
  }

  const handlePhotoChange = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setError('')
    setSuccess('')
    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      setError('Choose a PNG, JPEG, or WebP image.')
      setPhotoDataUrl('')
      setPhotoPreview(user.photoUrl || defaultAvatar)
      event.target.value = ''
      return
    }
    if (file.size > MAX_PHOTO_SIZE) {
      setError('The profile photo must be 3 MB or smaller.')
      setPhotoDataUrl('')
      setPhotoPreview(user.photoUrl || defaultAvatar)
      event.target.value = ''
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('The selected photo could not be read.')
        setPhotoDataUrl('')
        setPhotoPreview(user.photoUrl || defaultAvatar)
        return
      }
      setPhotoDataUrl(reader.result)
      setPhotoPreview(reader.result)
    }
    reader.onerror = () => {
      setError('The selected photo could not be read.')
      setPhotoDataUrl('')
      setPhotoPreview(user.photoUrl || defaultAvatar)
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSuccess('')
    setIsSaving(true)

    try {
      const result = await saveUserProfile({
        ...(profile || getProfileValues(user)),
        ...(photoDataUrl ? { photoDataUrl } : {}),
      })
      setUser(result.user)
      setProfile(getProfileValues(result.user))
      setPhotoDataUrl('')
      setPhotoPreview(result.user.photoUrl || defaultAvatar)
      setSuccess('Your profile has been saved.')
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const handlePasswordChange = (event) => {
    const { name, value } = event.target
    setPasswords((currentPasswords) => ({ ...currentPasswords, [name]: value }))
    setPasswordError('')
    setPasswordSuccess('')
  }

  const handlePasswordSubmit = async (event) => {
    event.preventDefault()
    setPasswordError('')
    setPasswordSuccess('')
    if (passwords.newPassword !== passwords.confirmPassword) {
      setPasswordError('The new passwords do not match.')
      return
    }

    setIsUpdatingPassword(true)
    try {
      const result = await changeAccountPassword(passwords)
      setPasswords(EMPTY_PASSWORDS)
      setPasswordSuccess(result.message)
    } catch (submitError) {
      setPasswordError(submitError.message)
    } finally {
      setIsUpdatingPassword(false)
    }
  }

  if (isLoading) {
    return (
      <div className="py-5 text-center">
        <CSpinner color="primary" />
      </div>
    )
  }

  if (loadError) {
    return (
      <CAlert color="danger" role="alert">
        <div>{loadError}</div>
        <CButton className="mt-3" color="primary" onClick={refreshUser}>
          Try again
        </CButton>
      </CAlert>
    )
  }

  if (!user) return null

  const profileValues = profile || getProfileValues(user)

  return (
    <CRow className="justify-content-center">
      <CCol xl={10}>
        <div className="mb-4">
          <h1 className="h3 mb-1">User profile</h1>
          <p className="text-body-secondary mb-0">Manage your account details and profile photo.</p>
        </div>
        <CCard className="mb-4">
          <CCardHeader className="fw-semibold">Profile settings</CCardHeader>
          <CCardBody>
            {error && (
              <CAlert color="danger" role="alert">
                {error}
              </CAlert>
            )}
            {success && (
              <CAlert color="success" role="status">
                {success}
              </CAlert>
            )}
            <CForm className="row g-3" onSubmit={handleSubmit}>
              <CCol xs={12}>
                <div className="d-flex flex-column flex-sm-row align-items-sm-center gap-3">
                  <CAvatar
                    src={photoPreview || user.photoUrl || defaultAvatar}
                    size="xl"
                    alt={`${user.fullName || 'User'} profile photo`}
                  />
                  <div className="flex-grow-1">
                    <CFormLabel htmlFor="profilePhoto">Profile photo</CFormLabel>
                    <CFormInput
                      id="profilePhoto"
                      name="profilePhoto"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoChange}
                    />
                    <div className="form-text">PNG, JPEG, or WebP. Maximum file size: 3 MB.</div>
                  </div>
                  <div>
                    <div className="small text-body-secondary mb-1">Account role</div>
                    <CBadge color="secondary">{user.role}</CBadge>
                  </div>
                </div>
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="fullName">Full name</CFormLabel>
                <CFormInput
                  id="fullName"
                  name="fullName"
                  value={profileValues.fullName}
                  onChange={handleProfileChange}
                  maxLength={100}
                  autoComplete="name"
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="username">Username</CFormLabel>
                <CFormInput
                  id="username"
                  name="username"
                  value={profileValues.username}
                  onChange={handleProfileChange}
                  minLength={3}
                  maxLength={32}
                  autoComplete="username"
                  required
                />
                <div className="form-text">
                  Use 3-32 letters, numbers, periods, underscores, or hyphens.
                </div>
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="email">Email address</CFormLabel>
                <CFormInput
                  id="email"
                  name="email"
                  type="email"
                  value={profileValues.email}
                  onChange={handleProfileChange}
                  maxLength={191}
                  autoComplete="email"
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="gender">Gender</CFormLabel>
                <CFormSelect
                  id="gender"
                  name="gender"
                  value={profileValues.gender}
                  onChange={handleProfileChange}
                  required
                >
                  <option value="" disabled>
                    Select gender
                  </option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </CFormSelect>
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="phoneNumber">Phone number</CFormLabel>
                <CFormInput
                  id="phoneNumber"
                  name="phoneNumber"
                  type="tel"
                  value={profileValues.phoneNumber}
                  onChange={handleProfileChange}
                  maxLength={30}
                  autoComplete="tel"
                />
              </CCol>
              <CCol xs={12}>
                <CFormLabel htmlFor="address">Address</CFormLabel>
                <CFormTextarea
                  id="address"
                  name="address"
                  value={profileValues.address}
                  onChange={handleProfileChange}
                  rows={3}
                  maxLength={500}
                  autoComplete="street-address"
                />
              </CCol>
              <CCol xs={12} className="d-flex justify-content-end">
                <CButton type="submit" color="primary" disabled={isSaving}>
                  {isSaving ? 'Saving...' : 'Save changes'}
                </CButton>
              </CCol>
            </CForm>
          </CCardBody>
        </CCard>
        <CCard className="mb-4">
          <CCardHeader className="fw-semibold">Change password</CCardHeader>
          <CCardBody>
            {passwordError && (
              <CAlert color="danger" role="alert">
                {passwordError}
              </CAlert>
            )}
            {passwordSuccess && (
              <CAlert color="success" role="status">
                {passwordSuccess}
              </CAlert>
            )}
            <CForm className="row g-3" onSubmit={handlePasswordSubmit}>
              <CCol md={6}>
                <CFormLabel htmlFor="currentPassword">Current password</CFormLabel>
                <CFormInput
                  id="currentPassword"
                  name="currentPassword"
                  type="password"
                  value={passwords.currentPassword}
                  onChange={handlePasswordChange}
                  autoComplete="current-password"
                  maxLength={128}
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="newPassword">New password</CFormLabel>
                <CFormInput
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  value={passwords.newPassword}
                  onChange={handlePasswordChange}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="confirmPassword">Confirm new password</CFormLabel>
                <CFormInput
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  value={passwords.confirmPassword}
                  onChange={handlePasswordChange}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </CCol>
              <CCol xs={12}>
                <div className="form-text">Use a password between 8 and 128 characters.</div>
              </CCol>
              <CCol xs={12} className="d-flex justify-content-end">
                <CButton type="submit" color="primary" disabled={isUpdatingPassword}>
                  {isUpdatingPassword ? 'Updating...' : 'Update password'}
                </CButton>
              </CCol>
            </CForm>
          </CCardBody>
        </CCard>
      </CCol>
    </CRow>
  )
}

export default Profile
