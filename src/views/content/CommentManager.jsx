import React, { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  CAlert,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CFormLabel,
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
import { useAuth } from '../../context/AuthContext'
import { deleteComment, getManagedComments, updateComment } from '../../utils/cms'

const formatDate = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const CommentManager = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const [comments, setComments] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)
  const [editBody, setEditBody] = useState('')
  const [deleting, setDeleting] = useState(null)
  const isAdmin = user?.role?.toLowerCase() === 'admin'

  useEffect(() => {
    if (isAuthLoading || !user) return undefined

    let isMounted = true
    getManagedComments()
      .then((result) => {
        if (isMounted) setComments(Array.isArray(result.comments) ? result.comments : [])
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

  const openEditor = (comment) => {
    setEditing(comment)
    setEditBody(comment.body)
    setError('')
  }

  const saveComment = async (event) => {
    event.preventDefault()
    if (!editing) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await updateComment(editing.id, editBody)
      setComments((current) =>
        current.map((comment) => (comment.id === result.comment.id ? result.comment : comment)),
      )
      setEditing(null)
      setNotice(result.message)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setSaving(false)
    }
  }

  const removeComment = async () => {
    if (!deleting) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await deleteComment(deleting.id)
      setComments((current) => current.filter((comment) => comment.id !== deleting.id))
      setDeleting(null)
      setNotice(result.message)
    } catch (deleteError) {
      setError(deleteError.message)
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
    return (
      <Navigate
        to="/authentication/login"
        replace
        state={{ message: 'Silakan masuk untuk melihat komentar Anda.' }}
      />
    )
  }

  return (
    <>
      <CRow>
        <CCol xs={12}>
          <CCard className="mb-4">
            <CCardHeader>
              <strong>Komentar</strong>
            </CCardHeader>
            <CCardBody>
              <p className="text-body-secondary">
                {isAdmin
                  ? 'Kelola semua komentar pada postingan.'
                  : 'Lihat dan kelola komentar yang Anda tulis.'}
              </p>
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
              {loading ? (
                <div className="py-4 text-center">
                  <CSpinner color="primary" />
                </div>
              ) : (
                <CTable align="middle" hover responsive>
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Postingan</CTableHeaderCell>
                      {isAdmin && <CTableHeaderCell>Penulis komentar</CTableHeaderCell>}
                      <CTableHeaderCell>Komentar</CTableHeaderCell>
                      <CTableHeaderCell>Tanggal</CTableHeaderCell>
                      <CTableHeaderCell>Aksi</CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {comments.length ? (
                      comments.map((comment) => (
                        <CTableRow key={comment.id}>
                          <CTableDataCell>
                            <Link to={`/blog/${comment.post_slug}`}>{comment.post_title}</Link>
                          </CTableDataCell>
                          {isAdmin && <CTableDataCell>{comment.author_name}</CTableDataCell>}
                          <CTableDataCell
                            style={{
                              minWidth: '240px',
                              maxWidth: '520px',
                              whiteSpace: 'pre-wrap',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {comment.body}
                          </CTableDataCell>
                          <CTableDataCell>{formatDate(comment.created_at)}</CTableDataCell>
                          <CTableDataCell>
                            <div className="d-flex gap-2">
                              <CButton
                                color="primary"
                                size="sm"
                                onClick={() => openEditor(comment)}
                              >
                                Edit
                              </CButton>
                              <CButton
                                color="danger"
                                size="sm"
                                onClick={() => setDeleting(comment)}
                              >
                                Hapus
                              </CButton>
                            </div>
                          </CTableDataCell>
                        </CTableRow>
                      ))
                    ) : (
                      <CTableRow>
                        <CTableDataCell colSpan={isAdmin ? 5 : 4} className="text-center py-4">
                          Belum ada komentar.
                        </CTableDataCell>
                      </CTableRow>
                    )}
                  </CTableBody>
                </CTable>
              )}
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CModal visible={Boolean(editing)} onClose={() => setEditing(null)}>
        <form onSubmit={saveComment}>
          <CModalHeader>
            <CModalTitle>Edit komentar</CModalTitle>
          </CModalHeader>
          <CModalBody>
            {error && (
              <CAlert color="danger" role="alert">
                {error}
              </CAlert>
            )}
            <div className="mb-3">
              <CFormLabel htmlFor="edit-comment-body">Komentar</CFormLabel>
              <CFormTextarea
                id="edit-comment-body"
                rows={5}
                maxLength={5000}
                required
                value={editBody}
                onChange={(event) => setEditBody(event.target.value)}
              />
              <div className="small text-body-secondary text-end">{editBody.length}/5000</div>
            </div>
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Batal
            </CButton>
            <CButton type="submit" color="primary" disabled={saving || !editBody.trim()}>
              {saving ? 'Menyimpan...' : 'Simpan'}
            </CButton>
          </CModalFooter>
        </form>
      </CModal>

      <CModal visible={Boolean(deleting)} onClose={() => setDeleting(null)}>
        <CModalHeader>
          <CModalTitle>Hapus komentar</CModalTitle>
        </CModalHeader>
        <CModalBody>
          {error && (
            <CAlert color="danger" role="alert">
              {error}
            </CAlert>
          )}
          Apakah Anda yakin ingin menghapus komentar ini?
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" onClick={() => setDeleting(null)} disabled={saving}>
            Batal
          </CButton>
          <CButton color="danger" onClick={removeComment} disabled={saving}>
            {saving ? 'Menghapus...' : 'Hapus komentar'}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  )
}

export default CommentManager
