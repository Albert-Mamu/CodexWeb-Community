import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  CAlert,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CForm,
  CFormInput,
  CFormLabel,
  CFormTextarea,
  CRow,
  CSpinner,
} from '@coreui/react'
import { useAuth } from '../../context/AuthContext'
import {
  getFrontPageSettings,
  getMedia,
  getMediaFileUrl,
  saveFrontPageSettings,
  uploadMedia,
} from '../../utils/cms'

const EMPTY_SETTINGS = { slides: [] }
const MAX_IMAGE_SIZE = 3 * 1024 * 1024

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read the selected image.'))
    reader.readAsDataURL(file)
  })

const FrontPageSettings = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const [settings, setSettings] = useState(EMPTY_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [mediaItems, setMediaItems] = useState([])

  useEffect(() => {
    if (isAuthLoading || user?.role?.toLowerCase() !== 'admin') return undefined

    let isMounted = true
    Promise.all([getFrontPageSettings(), getMedia()])
      .then(([settingsResult, mediaResult]) => {
        if (isMounted) {
          if (
            !Array.isArray(settingsResult.settings?.slides) ||
            settingsResult.settings.slides.length !== 5
          ) {
            throw new Error('The front-page API did not return all five slides.')
          }
          setSettings({ ...EMPTY_SETTINGS, ...settingsResult.settings })
          setMediaItems(Array.isArray(mediaResult.media) ? mediaResult.media : [])
        }
      })
      .catch((loadError) => {
        if (isMounted) setError(loadError.message)
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [isAuthLoading, user])

  const updateSettings = (index, field, value) =>
    setSettings((current) => ({
      ...current,
      slides: current.slides.map((slide, slideIndex) =>
        slideIndex === index ? { ...slide, [field]: value } : slide,
      ),
    }))

  const handleImageChange = async (event, index) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Choose a PNG, JPEG, or WebP image.')
      return
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError('The image must be 3 MB or smaller.')
      return
    }

    setUploading(true)
    setError('')
    setNotice('')
    try {
      const dataUrl = await readFileAsDataUrl(file)
      const result = await uploadMedia({
        fileName: file.name,
        dataUrl,
        altText: settings.slides[index].imageAlt || file.name.replace(/\.[^.]+$/, ''),
      })
      setSettings((current) => ({
        ...current,
        slides: current.slides.map((slide, slideIndex) =>
          slideIndex === index
            ? {
                ...slide,
                imageMediaId: result.media.id,
                imageAlt: slide.imageAlt || file.name.replace(/\.[^.]+$/, ''),
              }
            : slide,
        ),
      }))
      setMediaItems((current) => [result.media, ...current])
      setNotice('Image uploaded. Save the settings to publish it on the front-page.')
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setUploading(false)
    }
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await saveFrontPageSettings(settings)
      setSettings(result.settings)
      setNotice('Front-page settings saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  if (isAuthLoading) {
    return (
      <div className="py-5 text-center">
        <CSpinner color="primary" />
      </div>
    )
  }

  if (authError) {
    return (
      <CAlert color="danger" role="alert">
        {authError}
      </CAlert>
    )
  }

  if (!user) {
    return <Navigate to="/authentication/login" replace state={{ message: 'Please sign in.' }} />
  }

  if (user.role?.toLowerCase() !== 'admin') {
    return (
      <CAlert color="danger" role="alert">
        Administrator access is required.
      </CAlert>
    )
  }

  if (loading) {
    return (
      <div className="py-5 text-center">
        <CSpinner color="primary" />
      </div>
    )
  }

  return (
    <>
      <CRow className="justify-content-center">
        <CCol xl={10}>
          <CCard className="mb-4">
            <CCardHeader>
              <strong>Front-page</strong>
              <div className="small text-body-secondary">
                Edit the heading, description, and image for each homepage slide.
              </div>
            </CCardHeader>
            <CCardBody>
              {error && (
                <CAlert color="danger" role="alert">
                  {error}
                </CAlert>
              )}
              {notice && (
                <CAlert color="success" role="status">
                  {notice}
                </CAlert>
              )}
              <CForm onSubmit={handleSave}>
                {settings.slides.map((slide, index) => {
                  const selectedImage = mediaItems.find((item) => item.id === slide.imageMediaId)
                  const fieldId = (name) => `front-page-slide-${index + 1}-${name}`
                  return (
                    <CCard className="mb-3" key={index}>
                      <CCardHeader>
                        <strong>
                          Slide {index + 1}: {slide.eyebrow}
                        </strong>
                      </CCardHeader>
                      <CCardBody>
                        <div className="mb-3">
                          <CFormLabel htmlFor={fieldId('eyebrow')}>Small heading</CFormLabel>
                          <CFormInput
                            id={fieldId('eyebrow')}
                            maxLength={120}
                            value={slide.eyebrow}
                            onChange={(event) =>
                              updateSettings(index, 'eyebrow', event.target.value)
                            }
                            required
                          />
                        </div>
                        <div className="mb-3">
                          <CFormLabel htmlFor={fieldId('title')}>Main heading</CFormLabel>
                          <CFormInput
                            id={fieldId('title')}
                            maxLength={255}
                            value={slide.title}
                            onChange={(event) => updateSettings(index, 'title', event.target.value)}
                            required
                          />
                        </div>
                        <div className="mb-3">
                          <CFormLabel htmlFor={fieldId('description')}>Description</CFormLabel>
                          <CFormTextarea
                            id={fieldId('description')}
                            rows={3}
                            maxLength={1000}
                            value={slide.description}
                            onChange={(event) =>
                              updateSettings(index, 'description', event.target.value)
                            }
                            required
                          />
                        </div>
                        <div className="mb-3">
                          <CFormLabel htmlFor={fieldId('image')}>Slide image</CFormLabel>
                          <CFormInput
                            id={fieldId('image')}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={uploading}
                            onChange={(event) => handleImageChange(event, index)}
                          />
                          <div className="form-text">PNG, JPEG, or WebP, up to 3 MB.</div>
                        </div>
                        {selectedImage && (
                          <div className="mb-3">
                            <img
                              src={getMediaFileUrl(selectedImage.id)}
                              alt={slide.imageAlt || selectedImage.altText || ''}
                              className="img-fluid rounded"
                              style={{ maxHeight: '240px', objectFit: 'cover' }}
                            />
                          </div>
                        )}
                        {slide.imageMediaId && (
                          <div className="mb-3">
                            <CFormLabel htmlFor={fieldId('image-alt')}>
                              Image description
                            </CFormLabel>
                            <CFormInput
                              id={fieldId('image-alt')}
                              maxLength={255}
                              value={slide.imageAlt}
                              onChange={(event) =>
                                updateSettings(index, 'imageAlt', event.target.value)
                              }
                            />
                            <CButton
                              className="mt-2"
                              color="secondary"
                              variant="outline"
                              type="button"
                              onClick={() => {
                                updateSettings(index, 'imageMediaId', null)
                                updateSettings(index, 'imageAlt', '')
                              }}
                            >
                              Remove image
                            </CButton>
                          </div>
                        )}
                      </CCardBody>
                    </CCard>
                  )
                })}
                <CButton color="primary" type="submit" disabled={saving || uploading}>
                  {saving ? 'Saving…' : 'Save all slides'}
                </CButton>
              </CForm>
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>
    </>
  )
}

export default FrontPageSettings
