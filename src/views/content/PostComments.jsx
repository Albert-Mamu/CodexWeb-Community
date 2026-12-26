import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CAlert,
  CButton,
  CCard,
  CCardBody,
  CFormLabel,
  CFormTextarea,
  CSpinner,
} from '@coreui/react'
import { getCurrentUser } from '../../utils/auth'
import { createPostComment, getPostComments } from '../../utils/cms'

const formatDate = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

const PostComments = ({ slug }) => {
  const [comments, setComments] = useState([])
  const [user, setUser] = useState(null)
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let isMounted = true
    Promise.all([getPostComments(slug), getCurrentUser()])
      .then(([commentResult, sessionResult]) => {
        if (!isMounted) return
        setComments(commentResult.comments || [])
        setUser(sessionResult.user)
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
  }, [slug])

  const submitComment = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const result = await createPostComment(slug, body)
      setComments((current) => [...current, result.comment])
      setBody('')
      setNotice(result.message)
    } catch (submitError) {
      setError(submitError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-5" aria-labelledby="post-comments-heading">
      <h2 id="post-comments-heading" className="h3 mb-3">
        Komentar ({comments.length})
      </h2>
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
        <div className="py-3 text-center">
          <CSpinner color="primary" size="sm" />
        </div>
      ) : comments.length ? (
        <div className="d-grid gap-3 mb-4">
          {comments.map((comment) => (
            <CCard key={comment.id}>
              <CCardBody>
                <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
                  <strong>{comment.author_name}</strong>
                  <time className="small text-body-secondary" dateTime={comment.created_at}>
                    {formatDate(comment.created_at)}
                  </time>
                </div>
                <p className="mb-0" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {comment.body}
                </p>
              </CCardBody>
            </CCard>
          ))}
        </div>
      ) : (
        <p className="text-body-secondary mb-4">Belum ada komentar.</p>
      )}

      {user ? (
        <form onSubmit={submitComment}>
          <div className="mb-3">
            <CFormLabel htmlFor="post-comment">Tulis komentar</CFormLabel>
            <CFormTextarea
              id="post-comment"
              rows={4}
              maxLength={5000}
              required
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Bagikan pendapat Anda..."
            />
            <div className="small text-body-secondary text-end">{body.length}/5000</div>
          </div>
          <CButton type="submit" color="primary" disabled={saving || !body.trim()}>
            {saving ? 'Mengirim...' : 'Kirim komentar'}
          </CButton>
        </form>
      ) : (
        !loading && (
          <p className="text-body-secondary">
            <Link
              to="/authentication/login"
              state={{ message: 'Silakan masuk untuk berkomentar.' }}
            >
              Masuk
            </Link>{' '}
            untuk menulis komentar.
          </p>
        )
      )}
    </section>
  )
}

export default PostComments
