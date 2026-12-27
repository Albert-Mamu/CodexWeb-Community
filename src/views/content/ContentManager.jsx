import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  CAlert,
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CForm,
  CFormCheck,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import ContentEditor from '../../components/ContentEditor'
import { useAuth } from '../../context/AuthContext'
import {
  createCategory,
  createContent,
  deleteCategory,
  deleteContent,
  deleteMedia,
  getCategories,
  getContent,
  getMedia,
  getMediaFileUrl,
  updateContent,
  updateMedia,
  uploadMedia,
} from '../../utils/cms'

const EMPTY_CONTENT = {
  title: '',
  slug: '',
  body: '',
  status: 'draft',
  seoTitle: '',
  seoDescription: '',
  categoryIds: [],
  featuredMediaId: '',
  parentId: '',
  menuLocation: 'header',
}

const MAX_MEDIA_FILE_SIZE = 3 * 1024 * 1024

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const slugify = (value) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read the selected file.'))
    reader.readAsDataURL(file)
  })

const ContentManager = () => {
  const { user, isLoading: isAuthLoading } = useAuth()
  const isAdmin = user?.role?.toLowerCase() === 'admin'
  const [type, setType] = useState('post')
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [categories, setCategories] = useState([])
  const [media, setMedia] = useState([])
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorVisible, setEditorVisible] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [form, setForm] = useState(EMPTY_CONTENT)
  const [galleryVisible, setGalleryVisible] = useState(false)
  const [selectedMedia, setSelectedMedia] = useState(null)
  const [categoryName, setCategoryName] = useState('')
  const [uploadAltText, setUploadAltText] = useState('')
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploading, setUploading] = useState(false)
  const [galleryBusy, setGalleryBusy] = useState(false)
  const [savingMediaDetails, setSavingMediaDetails] = useState(false)
  const [mediaPickerMode, setMediaPickerMode] = useState(false)
  const editorRef = useRef(null)

  const loadContent = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await getContent(type, appliedSearch)
      setItems(Array.isArray(result.items) ? result.items : [])
      setTotal(Number(result.total) || 0)
    } catch (loadError) {
      setError(loadError.message)
    } finally {
      setLoading(false)
    }
  }, [type, appliedSearch])

  const loadSupportingData = useCallback(async () => {
    try {
      const results = await Promise.all([
        getCategories(),
        getMedia(),
        ...(isAdmin ? [getContent('page')] : []),
      ])
      const [categoryResult, mediaResult, pageResult] = results
      setCategories(Array.isArray(categoryResult.categories) ? categoryResult.categories : [])
      setMedia(Array.isArray(mediaResult.media) ? mediaResult.media : [])
      setPages(isAdmin && Array.isArray(pageResult?.items) ? pageResult.items : [])
    } catch (loadError) {
      setError(loadError.message)
    }
  }, [isAdmin])

  useEffect(() => {
    if (isAuthLoading || !user) return
    Promise.resolve().then(loadContent)
  }, [isAuthLoading, user, loadContent])

  useEffect(() => {
    if (isAuthLoading || !user) return
    Promise.resolve().then(loadSupportingData)
  }, [isAuthLoading, user, loadSupportingData])

  const visibleItems = useMemo(
    () =>
      statusFilter === 'all'
        ? items
        : items.filter((item) => (item.status || 'draft') === statusFilter),
    [items, statusFilter],
  )

  const openEditor = (item = null) => {
    setEditingItem(item)
    setForm({
      ...EMPTY_CONTENT,
      ...(item || {}),
      categoryIds: (item?.categoryIds || []).map(String),
      featuredMediaId: item?.featuredMediaId ? String(item.featuredMediaId) : '',
      parentId: item?.parentId ? String(item.parentId) : '',
      menuLocation: item?.menuLocation || 'header',
    })
    setError('')
    setNotice('')
    setEditorVisible(true)
  }

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
  }

  const handleTitleChange = (event) => {
    const title = event.target.value
    setForm((current) => ({
      ...current,
      title,
      slug: editingItem && current.slug !== slugify(current.title) ? current.slug : slugify(title),
    }))
  }

  const handleSave = async (event) => {
    event.preventDefault()
    const requestedStatus = event.nativeEvent.submitter?.value || form.status
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await editorRef.current?.uploadImages()
      const payload = {
        type,
        title: form.title.trim(),
        slug: form.slug.trim(),
        body: editorRef.current?.getContent() ?? form.body,
        status: requestedStatus,
        seoTitle: form.seoTitle.trim(),
        seoDescription: form.seoDescription.trim(),
        categoryIds: form.categoryIds,
        featuredMediaId: form.featuredMediaId || null,
        parentId: type === 'page' ? form.parentId || null : null,
        menuLocation: type === 'page' ? form.menuLocation : 'header',
      }
      if (editingItem) {
        await updateContent(editingItem.id, payload)
      } else {
        await createContent(payload)
      }
      setEditorVisible(false)
      setNotice(
        `${type === 'post' ? 'Post' : 'Page'} ${editingItem ? 'updated' : 'created'} as ${requestedStatus}.`,
      )
      await loadContent()
      if (type === 'page') await loadSupportingData()
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteContent = async (item) => {
    if (!window.confirm(`Delete “${item.title}”? This cannot be undone.`)) return
    setError('')
    setNotice('')
    try {
      await deleteContent(item.id)
      setNotice(`${type === 'post' ? 'Post' : 'Page'} deleted.`)
      await loadContent()
      if (type === 'page') await loadSupportingData()
    } catch (deleteError) {
      setError(deleteError.message)
    }
  }

  const handleAddCategory = async (event) => {
    event.preventDefault()
    const name = categoryName.trim()
    if (!name) return
    setError('')
    try {
      await createCategory({ name, slug: slugify(name) })
      setCategoryName('')
      await loadSupportingData()
      setNotice('Category created.')
    } catch (categoryError) {
      setError(categoryError.message)
    }
  }

  const handleDeleteCategory = async (category) => {
    if (!window.confirm(`Delete category “${category.name}”?`)) return
    setError('')
    try {
      await deleteCategory(category.id)
      setCategories((current) => current.filter((entry) => entry.id !== category.id))
      setForm((current) => ({
        ...current,
        categoryIds: current.categoryIds.filter((id) => id !== String(category.id)),
      }))
      setNotice('Category deleted.')
    } catch (categoryError) {
      setError(categoryError.message)
    }
  }

  const handleUpload = async (event) => {
    event.preventDefault()
    const formElement = event.currentTarget
    const file = formElement.elements.mediaFile.files[0]
    if (!file) return
    if (file.size > MAX_MEDIA_FILE_SIZE) {
      setError('Images must be 3 MB or smaller.')
      return
    }
    setUploading(true)
    setError('')
    try {
      const dataUrl = await readFileAsDataUrl(file)
      await uploadMedia({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataUrl,
        altText: uploadAltText.trim(),
        title: uploadTitle.trim(),
        description: uploadDescription.trim(),
      })
      setUploadAltText('')
      setUploadTitle('')
      setUploadDescription('')
      formElement.reset()
      const result = await getMedia()
      setMedia(Array.isArray(result.media) ? result.media : [])
      setNotice('Media uploaded.')
    } catch (uploadError) {
      setError(uploadError.message)
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteMedia = async (asset) => {
    if (!window.confirm(`Delete “${asset.fileName || asset.name || 'this media'}”?`)) return
    setGalleryBusy(true)
    setError('')
    try {
      await deleteMedia(asset.id)
      setMedia((current) => current.filter((entry) => entry.id !== asset.id))
      setForm((current) =>
        String(current.featuredMediaId) === String(asset.id)
          ? { ...current, featuredMediaId: '' }
          : current,
      )
      setNotice('Media deleted.')
    } catch (deleteError) {
      setError(deleteError.message)
    } finally {
      setGalleryBusy(false)
    }
  }

  const handleUpdateMedia = async (event) => {
    event.preventDefault()
    if (!selectedMedia) return
    setSavingMediaDetails(true)
    setError('')
    try {
      const result = await updateMedia(selectedMedia.id, {
        fileName: selectedMedia.fileName.trim(),
        title: selectedMedia.title.trim(),
        description: selectedMedia.description.trim(),
      })
      setMedia((current) =>
        current.map((entry) =>
          entry.id === result.media.id ? { ...entry, ...result.media } : entry,
        ),
      )
      setSelectedMedia(result.media)
      setNotice('Media details updated.')
    } catch (updateError) {
      setError(updateError.message)
    } finally {
      setSavingMediaDetails(false)
    }
  }

  const updateSelectedMediaField = (field, value) => {
    setSelectedMedia((current) => (current ? { ...current, [field]: value } : current))
  }

  const openMediaDetails = (asset) => {
    setSelectedMedia(asset)
    setError('')
  }

  const openGallery = (pickerMode) => {
    setMediaPickerMode(pickerMode)
    setGalleryVisible(true)
    setError('')
  }

  const chooseMedia = (asset) => {
    setForm((current) => ({ ...current, featuredMediaId: String(asset.id) }))
    setGalleryVisible(false)
  }

  if (isAuthLoading) {
    return (
      <div className="py-5 text-center">
        <CSpinner color="primary" />
      </div>
    )
  }
  if (!user) return <Navigate to="/authentication/login" replace />

  const featuredMedia = media.find((asset) => String(asset.id) === String(form.featuredMediaId))
  const pageParentOptions = pages.filter(
    (page) =>
      page.type === 'page' &&
      !page.parentId &&
      String(page.id) !== String(editingItem?.id) &&
      !(
        editingItem?.type === 'page' &&
        !editingItem.parentId &&
        pages.some((child) => String(child.parentId) === String(editingItem.id))
      ),
  )
  const selectedMediaUrl = selectedMedia
    ? new URL(selectedMedia.url || getMediaFileUrl(selectedMedia.id), window.location.origin).href
    : ''

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
        <div>
          <h1 className="h3 mb-1">Content</h1>
          <p className="text-body-secondary mb-0">Manage posts, pages, categories, and media.</p>
        </div>
        <CButton color="primary" onClick={() => openEditor()}>
          Create {type === 'post' ? 'post' : 'page'}
        </CButton>
      </div>

      {error && (
        <CAlert color="danger" dismissible onClose={() => setError('')}>
          {error}
        </CAlert>
      )}
      {notice && (
        <CAlert color="success" dismissible onClose={() => setNotice('')}>
          {notice}
        </CAlert>
      )}

      <CRow className="g-4">
        <CCol xs={12} xl={9}>
          <CCard className="mb-4">
            <CCardHeader className="bg-transparent">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                <div className="nav nav-underline">
                  {(isAdmin ? ['post', 'page'] : ['post']).map((contentType) => (
                    <button
                      key={contentType}
                      type="button"
                      className={`nav-link ${type === contentType ? 'active' : ''}`}
                      onClick={() => setType(contentType)}
                    >
                      {contentType === 'post' ? 'Posts' : 'Pages'}
                    </button>
                  ))}
                </div>
                <span className="text-body-secondary small">
                  {total} {type === 'post' ? 'posts' : 'pages'}
                </span>
              </div>
            </CCardHeader>
            <CCardBody>
              <CForm
                className="row g-2 align-items-center mb-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  setAppliedSearch(search.trim())
                }}
              >
                <CCol xs={12} md>
                  <CFormInput
                    type="search"
                    aria-label="Search content"
                    placeholder={`Search ${type === 'post' ? 'posts' : 'pages'}...`}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </CCol>
                <CCol xs="auto">
                  <CButton type="submit" color="secondary" variant="outline">
                    Search
                  </CButton>
                </CCol>
                <CCol xs={12} sm="auto">
                  <CFormSelect
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                  </CFormSelect>
                </CCol>
              </CForm>
              {loading ? (
                <div className="py-5 text-center">
                  <CSpinner color="primary" />
                </div>
              ) : visibleItems.length === 0 ? (
                <div className="py-5 text-center text-body-secondary">
                  {items.length
                    ? 'No items match this status.'
                    : `No ${type === 'post' ? 'posts' : 'pages'} found.`}
                </div>
              ) : (
                <CTable hover responsive align="middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell scope="col">Title</CTableHeaderCell>
                      <CTableHeaderCell scope="col">Categories</CTableHeaderCell>
                      <CTableHeaderCell scope="col">Status</CTableHeaderCell>
                      <CTableHeaderCell scope="col">Published</CTableHeaderCell>
                      <CTableHeaderCell scope="col" className="text-end">
                        Actions
                      </CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {visibleItems.map((item) => (
                      <CTableRow key={item.id}>
                        <CTableDataCell>
                          <div className="fw-semibold">{item.title || 'Untitled'}</div>
                          <div className="small text-body-secondary">
                            {item.slug ? `/${item.slug}` : 'No slug'}
                          </div>
                          {type === 'page' && item.parentId && (
                            <div className="small text-body-secondary">
                              Subpage of{' '}
                              {pages.find((page) => String(page.id) === String(item.parentId))
                                ?.title || 'another page'}
                            </div>
                          )}
                          {item.status === 'published' && (
                            <a
                              className="small"
                              href={
                                item.type === 'post'
                                  ? `/blog/${encodeURIComponent(item.slug)}`
                                  : `/pages/${encodeURIComponent(item.slug)}`
                              }
                            >
                              View published
                            </a>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>
                          {(item.categoryIds || []).length ? (
                            (item.categoryIds || [])
                              .map((categoryId) => {
                                const category = categories.find(
                                  (entry) => String(entry.id) === String(categoryId),
                                )
                                return category?.name
                              })
                              .filter(Boolean)
                              .join(', ')
                          ) : (
                            <span className="text-body-secondary">—</span>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>
                          <CBadge
                            color={
                              (item.status || 'draft') === 'published' ? 'success' : 'secondary'
                            }
                          >
                            {item.status || 'draft'}
                          </CBadge>
                        </CTableDataCell>
                        <CTableDataCell>
                          {formatDate(item.publishedAt) || (
                            <span className="text-body-secondary">—</span>
                          )}
                        </CTableDataCell>
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton
                            size="sm"
                            color="primary"
                            variant="ghost"
                            onClick={() => openEditor(item)}
                          >
                            Edit
                          </CButton>
                          <CButton
                            size="sm"
                            color="danger"
                            variant="ghost"
                            onClick={() => handleDeleteContent(item)}
                          >
                            Delete
                          </CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </CCardBody>
          </CCard>

          <CCard>
            <CCardHeader className="bg-transparent">
              <strong>Media library</strong>
            </CCardHeader>
            <CCardBody>
              <p className="text-body-secondary">
                Upload and organize image assets, then select them as featured media while editing
                content.
              </p>
              <CButton color="secondary" variant="outline" onClick={() => openGallery(false)}>
                Open media gallery
              </CButton>
            </CCardBody>
          </CCard>
        </CCol>

        <CCol xs={12} xl={3}>
          <CCard>
            <CCardHeader className="bg-transparent">
              <strong>Categories</strong>
            </CCardHeader>
            <CCardBody>
              <CForm className="d-flex gap-2 mb-3" onSubmit={handleAddCategory}>
                <CFormInput
                  aria-label="New category name"
                  placeholder="Category name"
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                  required
                  maxLength={100}
                />
                <CButton type="submit" color="primary" aria-label="Add category">
                  Add
                </CButton>
              </CForm>
              {categories.length ? (
                <ul className="list-group list-group-flush">
                  {categories.map((category) => (
                    <li
                      key={category.id}
                      className="list-group-item px-0 d-flex justify-content-between align-items-center gap-2"
                    >
                      <span>{category.name}</span>
                      <CButton
                        size="sm"
                        color="danger"
                        variant="ghost"
                        aria-label={`Delete ${category.name}`}
                        onClick={() => handleDeleteCategory(category)}
                      >
                        Delete
                      </CButton>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="small text-body-secondary">No categories yet.</div>
              )}
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CModal
        visible={editorVisible}
        onClose={() => setEditorVisible(false)}
        size="xl"
        alignment="center"
      >
        <CForm onSubmit={handleSave}>
          <CModalHeader>
            <CModalTitle>
              {editingItem ? 'Edit' : 'Create'} {type === 'post' ? 'post' : 'page'}
            </CModalTitle>
          </CModalHeader>
          <CModalBody>
            <CRow className="g-4">
              <CCol xs={12} lg={8}>
                <div className="mb-3">
                  <CFormLabel htmlFor="contentTitle">Title</CFormLabel>
                  <CFormInput
                    id="contentTitle"
                    value={form.title}
                    onChange={handleTitleChange}
                    required
                    maxLength={200}
                  />
                </div>
                <div className="mb-3">
                  <CFormLabel htmlFor="contentSlug">Slug</CFormLabel>
                  <CFormInput
                    id="contentSlug"
                    value={form.slug}
                    onChange={(event) => updateForm('slug', event.target.value)}
                    required
                    maxLength={191}
                  />
                </div>
                <div className="mb-3">
                  <CFormLabel htmlFor="contentBody">Body</CFormLabel>
                  <ContentEditor
                    editorRef={editorRef}
                    value={form.body}
                    onChange={(value) => updateForm('body', value)}
                  />
                </div>
                <CCard className="mb-3">
                  <CCardHeader className="bg-transparent">
                    <strong>Search engine preview</strong>
                  </CCardHeader>
                  <CCardBody>
                    <div className="mb-3">
                      <CFormLabel htmlFor="seoTitle">SEO title</CFormLabel>
                      <CFormInput
                        id="seoTitle"
                        value={form.seoTitle}
                        onChange={(event) => updateForm('seoTitle', event.target.value)}
                        maxLength={255}
                      />
                    </div>
                    <div>
                      <CFormLabel htmlFor="seoDescription">Meta description</CFormLabel>
                      <CFormTextarea
                        id="seoDescription"
                        rows={3}
                        value={form.seoDescription}
                        onChange={(event) => updateForm('seoDescription', event.target.value)}
                        maxLength={320}
                      />
                    </div>
                  </CCardBody>
                </CCard>
              </CCol>
              <CCol xs={12} lg={4}>
                {type === 'page' && (
                  <CCard className="mb-3">
                    <CCardHeader className="bg-transparent">
                      <strong>Page hierarchy</strong>
                    </CCardHeader>
                    <CCardBody>
                      <CFormLabel htmlFor="pageParent">Parent page</CFormLabel>
                      <CFormSelect
                        id="pageParent"
                        value={form.parentId}
                        onChange={(event) => updateForm('parentId', event.target.value)}
                      >
                        <option value="">Main page (no parent)</option>
                        {pageParentOptions.map((page) => (
                          <option key={page.id} value={page.id}>
                            {page.title}
                          </option>
                        ))}
                      </CFormSelect>
                      <div className="small text-body-secondary mt-2">
                        Subpages appear under their main page in the public menu.
                      </div>
                      <CFormLabel htmlFor="pageMenuLocation" className="mt-3">
                        Menu location
                      </CFormLabel>
                      <CFormSelect
                        id="pageMenuLocation"
                        value={form.menuLocation}
                        onChange={(event) => updateForm('menuLocation', event.target.value)}
                      >
                        <option value="header">Top menu</option>
                        <option value="footer">Footer menu</option>
                      </CFormSelect>
                      <div className="small text-body-secondary mt-2">
                        Choose where this published page link appears.
                      </div>
                    </CCardBody>
                  </CCard>
                )}
                <CCard className="mb-3">
                  <CCardHeader className="bg-transparent">
                    <strong>Publish</strong>
                  </CCardHeader>
                  <CCardBody>
                    <CFormLabel htmlFor="contentStatus">Status</CFormLabel>
                    <CFormSelect
                      id="contentStatus"
                      value={form.status}
                      onChange={(event) => updateForm('status', event.target.value)}
                    >
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                    </CFormSelect>
                  </CCardBody>
                </CCard>
                <CCard className="mb-3">
                  <CCardHeader className="bg-transparent">
                    <strong>Categories</strong>
                  </CCardHeader>
                  <CCardBody>
                    {categories.length ? (
                      categories.map((category) => (
                        <CFormCheck
                          key={category.id}
                          id={`category-${category.id}`}
                          label={category.name}
                          checked={form.categoryIds.includes(String(category.id))}
                          onChange={(event) => {
                            const id = String(category.id)
                            updateForm(
                              'categoryIds',
                              event.target.checked
                                ? [...form.categoryIds, id]
                                : form.categoryIds.filter((selectedId) => selectedId !== id),
                            )
                          }}
                        />
                      ))
                    ) : (
                      <span className="small text-body-secondary">
                        Create a category to assign it here.
                      </span>
                    )}
                  </CCardBody>
                </CCard>
                <CCard>
                  <CCardHeader className="bg-transparent">
                    <strong>Featured media</strong>
                  </CCardHeader>
                  <CCardBody>
                    {featuredMedia && (
                      <img
                        src={getMediaFileUrl(featuredMedia.id)}
                        alt={featuredMedia.altText || featuredMedia.fileName || ''}
                        className="img-fluid rounded mb-3 w-100"
                        style={{ maxHeight: '180px', objectFit: 'cover' }}
                      />
                    )}
                    <CButton
                      color="secondary"
                      variant="outline"
                      className="w-100"
                      onClick={() => openGallery(true)}
                    >
                      {featuredMedia ? 'Change image' : 'Choose image'}
                    </CButton>
                    {featuredMedia && (
                      <CButton
                        color="danger"
                        variant="ghost"
                        className="w-100 mt-2"
                        onClick={() => updateForm('featuredMediaId', '')}
                      >
                        Remove image
                      </CButton>
                    )}
                  </CCardBody>
                </CCard>
              </CCol>
            </CRow>
          </CModalBody>
          <CModalFooter className="justify-content-between">
            <CButton
              color="secondary"
              variant="ghost"
              onClick={() => setEditorVisible(false)}
              disabled={saving}
            >
              Cancel
            </CButton>
            <div className="d-flex gap-2">
              <CButton
                type="submit"
                color="secondary"
                variant="outline"
                value="draft"
                disabled={saving}
              >
                {saving ? <CSpinner size="sm" /> : 'Save draft'}
              </CButton>
              <CButton type="submit" color="primary" value="published" disabled={saving}>
                {saving ? <CSpinner size="sm" /> : editingItem ? 'Update & publish' : 'Publish'}
              </CButton>
            </div>
          </CModalFooter>
        </CForm>
      </CModal>

      <CModal
        visible={galleryVisible}
        onClose={() => setGalleryVisible(false)}
        size="xl"
        alignment="center"
      >
        <CModalHeader>
          <CModalTitle>{mediaPickerMode ? 'Choose featured image' : 'Media library'}</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <CForm
            className="row g-2 align-items-end border-bottom pb-3 mb-3"
            onSubmit={handleUpload}
          >
            <CCol xs={12} md={4}>
              <CFormLabel htmlFor="mediaFile">Upload image</CFormLabel>
              <CFormInput
                id="mediaFile"
                name="mediaFile"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                required
              />
            </CCol>
            <CCol xs={12} md={4}>
              <CFormLabel htmlFor="mediaTitle">Title</CFormLabel>
              <CFormInput
                id="mediaTitle"
                value={uploadTitle}
                onChange={(event) => setUploadTitle(event.target.value)}
                maxLength={255}
              />
            </CCol>
            <CCol xs={12} md={4}>
              <CFormLabel htmlFor="mediaDescription">Description</CFormLabel>
              <CFormTextarea
                id="mediaDescription"
                value={uploadDescription}
                onChange={(event) => setUploadDescription(event.target.value)}
                maxLength={1000}
                rows={1}
              />
            </CCol>
            <CCol xs={12} md={10}>
              <CFormLabel htmlFor="mediaAltText">Alt text</CFormLabel>
              <CFormInput
                id="mediaAltText"
                value={uploadAltText}
                onChange={(event) => setUploadAltText(event.target.value)}
                maxLength={255}
              />
            </CCol>
            <CCol xs={12} md={2}>
              <CButton type="submit" color="primary" className="w-100" disabled={uploading}>
                {uploading ? <CSpinner size="sm" /> : 'Upload'}
              </CButton>
            </CCol>
          </CForm>
          {media.length ? (
            <CRow className="g-3">
              {media.map((asset) => (
                <CCol xs={6} md={4} lg={3} key={asset.id}>
                  <CCard className="h-100 overflow-hidden">
                    <button
                      type="button"
                      className="d-block w-100 border-0 p-0 bg-transparent"
                      onClick={() => openMediaDetails(asset)}
                      aria-label={`View details for ${asset.fileName || asset.name || 'image'}`}
                    >
                      <img
                        src={getMediaFileUrl(asset.id)}
                        alt={asset.altText || asset.fileName || ''}
                        className="card-img-top"
                        style={{ height: '150px', objectFit: 'cover' }}
                      />
                    </button>
                    <CCardBody className="p-2">
                      <div className="small text-truncate mb-2" title={asset.fileName}>
                        {asset.fileName || asset.name || 'Image'}
                      </div>
                      {mediaPickerMode ? (
                        <CButton
                          size="sm"
                          color="primary"
                          className="w-100"
                          onClick={() => chooseMedia(asset)}
                        >
                          Select
                        </CButton>
                      ) : (
                        <CButton
                          size="sm"
                          color="danger"
                          variant="outline"
                          className="w-100"
                          disabled={galleryBusy}
                          onClick={() => handleDeleteMedia(asset)}
                        >
                          Delete
                        </CButton>
                      )}
                    </CCardBody>
                  </CCard>
                </CCol>
              ))}
            </CRow>
          ) : (
            <div className="py-5 text-center text-body-secondary">No media uploaded yet.</div>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="ghost" onClick={() => setGalleryVisible(false)}>
            Close
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal
        visible={Boolean(selectedMedia)}
        onClose={() => setSelectedMedia(null)}
        alignment="center"
      >
        {selectedMedia && (
          <>
            <CModalHeader>
              <CModalTitle>Media details</CModalTitle>
            </CModalHeader>
            <CForm id="mediaDetailsForm" onSubmit={handleUpdateMedia}>
              <CModalBody>
                {error && <CAlert color="danger">{error}</CAlert>}
                <img
                  src={getMediaFileUrl(selectedMedia.id)}
                  alt={selectedMedia.altText || selectedMedia.fileName || ''}
                  className="img-fluid rounded mb-3"
                />
                <CFormLabel htmlFor="mediaDetailsFileName">File name</CFormLabel>
                <CFormInput
                  id="mediaDetailsFileName"
                  value={selectedMedia.fileName}
                  onChange={(event) => updateSelectedMediaField('fileName', event.target.value)}
                  maxLength={255}
                  required
                />
                <CFormLabel htmlFor="mediaDetailsTitle" className="mt-3">
                  Title
                </CFormLabel>
                <CFormInput
                  id="mediaDetailsTitle"
                  value={selectedMedia.title}
                  onChange={(event) => updateSelectedMediaField('title', event.target.value)}
                  maxLength={255}
                  required
                />
                <CFormLabel htmlFor="mediaDetailsDescription" className="mt-3">
                  Description
                </CFormLabel>
                <CFormTextarea
                  id="mediaDetailsDescription"
                  value={selectedMedia.description}
                  onChange={(event) => updateSelectedMediaField('description', event.target.value)}
                  maxLength={1000}
                  rows={3}
                />
                <dl className="row mt-3 mb-0">
                  <dt className="col-sm-4">URL</dt>
                  <dd className="col-sm-8 text-break">
                    <a href={selectedMediaUrl} target="_blank" rel="noreferrer">
                      {selectedMediaUrl}
                    </a>
                  </dd>
                </dl>
              </CModalBody>
            </CForm>
            <CModalFooter>
              <CButton
                type="button"
                color="secondary"
                variant="ghost"
                onClick={() => setSelectedMedia(null)}
              >
                Close
              </CButton>
              <CButton
                type="submit"
                form="mediaDetailsForm"
                color="primary"
                disabled={savingMediaDetails}
              >
                {savingMediaDetails ? <CSpinner size="sm" /> : 'Save changes'}
              </CButton>
            </CModalFooter>
          </>
        )}
      </CModal>
    </>
  )
}

export default ContentManager
