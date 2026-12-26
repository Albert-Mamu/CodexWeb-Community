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
  CFormSwitch,
  CFormTextarea,
  CRow,
  CSpinner,
} from '@coreui/react'
import { useAuth } from '../../context/AuthContext'
import { useSiteBranding } from '../../context/SiteBrandingContext'
import {
  DEFAULT_SITE_SETTINGS,
  getMediaFileUrl,
  getPublicSiteSettings,
  saveSiteSettings,
  uploadMedia,
} from '../../utils/cms'

const MAX_IMAGE_SIZE = 3 * 1024 * 1024

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })

const SiteSettings = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const { updateSiteSettings } = useSiteBranding()
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (isAuthLoading || user?.role?.toLowerCase() !== 'admin') return undefined

    let isMounted = true
    getPublicSiteSettings()
      .then((result) => {
        if (isMounted) setSettings({ ...DEFAULT_SITE_SETTINGS, ...result.settings })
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

  const updateSetting = (field, value) => setSettings((current) => ({ ...current, [field]: value }))

  const handleImageChange = async (event, settingField) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const isFavicon = settingField === 'faviconMediaId'
    const acceptedTypes = isFavicon ? ['image/png'] : ['image/png', 'image/jpeg', 'image/webp']
    if (!acceptedTypes.includes(file.type)) {
      setError(
        isFavicon ? 'Favicon harus berupa file PNG.' : 'Logo harus berupa PNG, JPEG, atau WebP.',
      )
      return
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setError('Ukuran gambar maksimal 3 MB.')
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
        altText: isFavicon ? 'Favicon situs' : 'Logo situs',
      })
      updateSetting(settingField, result.media.id)
      setNotice('Gambar berhasil diunggah. Simpan pengaturan untuk menerapkannya.')
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setUploading(false)
    }
  }

  const handleSave = async (event) => {
    event.preventDefault()
    if (uploading) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await saveSiteSettings(settings)
      setSettings(result.settings)
      updateSiteSettings(result.settings)
      setNotice('Pengaturan situs berhasil disimpan.')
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
    <CRow className="justify-content-center">
      <CCol xl={10}>
        <CCard className="mb-4">
          <CCardHeader>
            <strong>Pengaturan situs</strong>
            <div className="small text-body-secondary">
              Atur identitas situs, footer, dan informasi SEO yang digunakan pada halaman publik.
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
              <h5 className="mb-3">Identitas situs</h5>
              <div className="mb-3">
                <CFormLabel htmlFor="site-name">Nama situs</CFormLabel>
                <CFormInput
                  id="site-name"
                  value={settings.siteName}
                  maxLength={100}
                  onChange={(event) => updateSetting('siteName', event.target.value)}
                  required
                />
              </div>
              <div className="mb-4">
                <CFormLabel htmlFor="site-tagline">Slogan</CFormLabel>
                <CFormInput
                  id="site-tagline"
                  value={settings.tagline}
                  maxLength={180}
                  onChange={(event) => updateSetting('tagline', event.target.value)}
                  placeholder="Slogan singkat situs"
                />
              </div>

              <h5 className="mb-3">Logo dan favicon</h5>
              <div className="mb-4">
                <CFormLabel htmlFor="site-logo-file">Logo situs</CFormLabel>
                <CFormInput
                  id="site-logo-file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploading}
                  onChange={(event) => handleImageChange(event, 'logoMediaId')}
                />
                <div className="form-text">PNG, JPEG, atau WebP, maksimal 3 MB.</div>
                {settings.logoMediaId && (
                  <div className="d-flex align-items-center gap-3 mt-3">
                    <img
                      src={getMediaFileUrl(settings.logoMediaId)}
                      alt="Pratinjau logo situs"
                      style={{ width: 140, height: 64, objectFit: 'contain' }}
                    />
                    <CButton
                      color="danger"
                      variant="outline"
                      type="button"
                      disabled={uploading}
                      onClick={() => updateSetting('logoMediaId', null)}
                    >
                      Hapus logo
                    </CButton>
                  </div>
                )}
              </div>
              <div className="mb-4">
                <CFormLabel htmlFor="site-favicon-file">Favicon situs</CFormLabel>
                <CFormInput
                  id="site-favicon-file"
                  type="file"
                  accept="image/png"
                  disabled={uploading}
                  onChange={(event) => handleImageChange(event, 'faviconMediaId')}
                />
                <div className="form-text">
                  Gunakan PNG persegi, disarankan 32×32 atau 48×48 piksel, maksimal 3 MB.
                </div>
                {settings.faviconMediaId && (
                  <div className="d-flex align-items-center gap-3 mt-3">
                    <img
                      src={getMediaFileUrl(settings.faviconMediaId)}
                      alt="Pratinjau favicon situs"
                      style={{ width: 40, height: 40, objectFit: 'contain' }}
                    />
                    <CButton
                      color="danger"
                      variant="outline"
                      type="button"
                      disabled={uploading}
                      onClick={() => updateSetting('faviconMediaId', null)}
                    >
                      Hapus favicon
                    </CButton>
                  </div>
                )}
              </div>

              <h5 className="mb-3">Footer</h5>
              <div className="mb-4">
                <CFormLabel htmlFor="site-footer">Teks footer</CFormLabel>
                <CFormTextarea
                  id="site-footer"
                  value={settings.footerText}
                  maxLength={500}
                  rows={3}
                  onChange={(event) => updateSetting('footerText', event.target.value)}
                  required
                />
                <div className="form-text">
                  Ditampilkan di bawah menu footer. Kelompok menu dibuat dari halaman yang
                  ditempatkan di menu Footer; halaman induk menjadi judul kolom dan subhalamannya
                  menjadi tautan.
                </div>
              </div>
              <div className="mb-4">
                <CFormLabel htmlFor="site-footer-background">Warna latar footer</CFormLabel>
                <div className="d-flex align-items-center gap-3">
                  <CFormInput
                    id="site-footer-background"
                    type="color"
                    value={settings.footerBackgroundColor}
                    onChange={(event) => updateSetting('footerBackgroundColor', event.target.value)}
                    aria-label="Pilih warna latar footer"
                    style={{ width: '4rem', height: '2.5rem', padding: '0.2rem' }}
                  />
                  <span className="font-monospace">{settings.footerBackgroundColor}</span>
                </div>
                <div className="form-text">
                  Warna navy-ungu bawaan menyatu dengan palet utama situs. Anda dapat memilih warna
                  lain yang sesuai dengan identitas visual.
                </div>
              </div>

              <h5 className="mb-3">SEO</h5>
              <div className="mb-3">
                <CFormLabel htmlFor="site-seo-title">Judul SEO default</CFormLabel>
                <CFormInput
                  id="site-seo-title"
                  value={settings.seoTitle}
                  maxLength={255}
                  onChange={(event) => updateSetting('seoTitle', event.target.value)}
                  required
                />
              </div>
              <div className="mb-3">
                <CFormLabel htmlFor="site-seo-description">Deskripsi SEO default</CFormLabel>
                <CFormTextarea
                  id="site-seo-description"
                  value={settings.seoDescription}
                  maxLength={320}
                  rows={3}
                  onChange={(event) => updateSetting('seoDescription', event.target.value)}
                  required
                />
              </div>
              <div className="mb-4">
                <CFormSwitch
                  id="site-indexing"
                  label="Izinkan mesin pencari mengindeks situs"
                  checked={settings.allowSearchIndexing}
                  onChange={(event) => updateSetting('allowSearchIndexing', event.target.checked)}
                />
                <div className="form-text">
                  Jika dimatikan, halaman publik akan memakai instruksi noindex dan nofollow.
                </div>
              </div>

              <CCard className="mb-4 border-warning">
                <CCardBody>
                  <h5>Konfigurasi .htaccess</h5>
                  <p className="mb-0">
                    File .htaccess adalah konfigurasi server Apache, bukan pengaturan konten. Untuk
                    mencegah perubahan aturan server yang dapat memutus akses atau melemahkan
                    keamanan, file ini tidak dapat diedit dari dashboard. Kelola melalui hosting
                    atau proses deployment server.
                  </p>
                </CCardBody>
              </CCard>

              <CButton color="primary" type="submit" disabled={saving || uploading}>
                {saving ? 'Menyimpan…' : uploading ? 'Mengunggah gambar…' : 'Simpan pengaturan'}
              </CButton>
            </CForm>
          </CCardBody>
        </CCard>
      </CCol>
    </CRow>
  )
}

export default SiteSettings
