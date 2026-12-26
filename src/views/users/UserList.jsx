import React, { useEffect, useState } from 'react'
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
  CFormInput,
  CFormLabel,
  CFormSelect,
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
import { deleteManagedUser, getManagedUsers, updateManagedUser } from '../../utils/adminUsers'

const PAGE_SIZE = 25
const EMPTY_USER = {
  id: '',
  fullName: '',
  username: '',
  email: '',
  gender: '',
  phoneNumber: '',
  address: '',
  active: true,
  role: 'User',
}

const UserList = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const [users, setUsers] = useState([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [isLoadingUsers, setIsLoadingUsers] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editingUser, setEditingUser] = useState(null)
  const [editValues, setEditValues] = useState(EMPTY_USER)
  const [deletingUser, setDeletingUser] = useState(null)

  useEffect(() => {
    if (isAuthLoading || user?.role?.toLowerCase() !== 'admin') return undefined

    let isMounted = true
    getManagedUsers(page)
      .then((result) => {
        if (isMounted) {
          const resultPageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
          if (page > resultPageCount) {
            setPage(resultPageCount)
            return
          }
          setUsers(result.users)
          setTotal(result.total)
        }
      })
      .catch((loadError) => {
        if (isMounted) setError(loadError.message)
      })
      .finally(() => {
        if (isMounted) setIsLoadingUsers(false)
      })

    return () => {
      isMounted = false
    }
  }, [isAuthLoading, page, user])

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const openEdit = (selectedUser) => {
    setEditingUser(selectedUser)
    setEditValues({ ...EMPTY_USER, ...selectedUser })
    setError('')
  }

  const handleEditChange = (event) => {
    const { name, value } = event.target
    setEditValues((current) => ({
      ...current,
      [name]: name === 'active' ? value === 'true' : value,
    }))
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setIsSaving(true)
    try {
      const result = await updateManagedUser(editValues.id, editValues)
      setUsers((current) =>
        current.map((item) => (item.id === result.user.id ? result.user : item)),
      )
      setEditingUser(null)
      setNotice(result.message)
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deletingUser) return
    setError('')
    setNotice('')
    setIsSaving(true)
    try {
      const result = await deleteManagedUser(deletingUser.id)
      const remainingUsersOnPage = users.length - 1
      setDeletingUser(null)
      setNotice(result.message)
      if (remainingUsersOnPage === 0 && page > 1) {
        setIsLoadingUsers(true)
        setPage((current) => current - 1)
      } else {
        setIsLoadingUsers(true)
        try {
          const refreshed = await getManagedUsers(page)
          const refreshedPageCount = Math.max(1, Math.ceil(refreshed.total / PAGE_SIZE))
          if (page > refreshedPageCount) {
            setPage(refreshedPageCount)
          } else {
            setUsers(refreshed.users)
            setTotal(refreshed.total)
            setIsLoadingUsers(false)
          }
        } catch (refreshError) {
          setError(refreshError.message)
          setIsLoadingUsers(false)
        }
      }
    } catch (deleteError) {
      setError(deleteError.message)
    } finally {
      setIsSaving(false)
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
        state={{ message: 'Please sign in to view the user list.' }}
      />
    )
  }

  if (user.role?.toLowerCase() !== 'admin') {
    return (
      <CAlert color="danger" role="alert">
        Administrator access is required to view this page.
      </CAlert>
    )
  }

  const firstUserNumber = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const lastUserNumber = Math.min(page * PAGE_SIZE, total)

  return (
    <>
      <CRow>
        <CCol xs={12}>
          <CCard className="mb-4">
            <CCardHeader>
              <strong>List User</strong>
            </CCardHeader>
            <CCardBody>
              <p className="text-body-secondary">
                Manage registered accounts. Each page displays up to {PAGE_SIZE} users.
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
              {isLoadingUsers ? (
                <div className="py-4 text-center">
                  <CSpinner color="primary" />
                </div>
              ) : (
                <>
                  <div className="table-responsive">
                    <CTable hover align="middle">
                      <CTableHead>
                        <CTableRow>
                          <CTableHeaderCell scope="col">Full Name</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Username</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Email</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Gender</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Phone Number</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Role</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Status</CTableHeaderCell>
                          <CTableHeaderCell scope="col">Actions</CTableHeaderCell>
                        </CTableRow>
                      </CTableHead>
                      <CTableBody>
                        {users.map((item) => (
                          <CTableRow key={item.id}>
                            <CTableDataCell>{item.fullName}</CTableDataCell>
                            <CTableDataCell>{item.username}</CTableDataCell>
                            <CTableDataCell>{item.email}</CTableDataCell>
                            <CTableDataCell>{item.gender || '—'}</CTableDataCell>
                            <CTableDataCell>{item.phoneNumber || '—'}</CTableDataCell>
                            <CTableDataCell>
                              <CBadge color={item.role === 'Admin' ? 'danger' : 'secondary'}>
                                {item.role}
                              </CBadge>
                            </CTableDataCell>
                            <CTableDataCell>
                              <CBadge color={item.active ? 'success' : 'secondary'}>
                                {item.active ? 'Active' : 'Inactive'}
                              </CBadge>
                            </CTableDataCell>
                            <CTableDataCell>
                              <div className="d-flex gap-2">
                                <CButton
                                  size="sm"
                                  color="primary"
                                  variant="outline"
                                  onClick={() => openEdit(item)}
                                >
                                  Edit
                                </CButton>
                                <CButton
                                  size="sm"
                                  color="danger"
                                  variant="outline"
                                  disabled={item.id === user.id || isSaving}
                                  onClick={() => setDeletingUser(item)}
                                >
                                  Delete
                                </CButton>
                              </div>
                            </CTableDataCell>
                          </CTableRow>
                        ))}
                        {users.length === 0 && (
                          <CTableRow>
                            <CTableDataCell colSpan={8} className="text-center text-body-secondary">
                              No users found.
                            </CTableDataCell>
                          </CTableRow>
                        )}
                      </CTableBody>
                    </CTable>
                  </div>
                  <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3">
                    <span className="text-body-secondary">
                      Showing {firstUserNumber}-{lastUserNumber} of {total} users
                    </span>
                    <div className="d-flex align-items-center gap-2">
                      <CButton
                        color="secondary"
                        variant="outline"
                        disabled={page <= 1 || isLoadingUsers}
                        onClick={() => {
                          setError('')
                          setIsLoadingUsers(true)
                          setPage((current) => current - 1)
                        }}
                      >
                        Previous
                      </CButton>
                      <span>
                        Page {page} of {pageCount}
                      </span>
                      <CButton
                        color="secondary"
                        variant="outline"
                        disabled={page >= pageCount || isLoadingUsers}
                        onClick={() => {
                          setError('')
                          setIsLoadingUsers(true)
                          setPage((current) => current + 1)
                        }}
                      >
                        Next
                      </CButton>
                    </div>
                  </div>
                </>
              )}
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CModal visible={Boolean(editingUser)} onClose={() => setEditingUser(null)} size="lg">
        <CModalHeader closeButton>
          <CModalTitle>Edit User</CModalTitle>
        </CModalHeader>
        <CForm onSubmit={handleSave}>
          <CModalBody>
            <CRow className="g-3">
              <CCol md={6}>
                <CFormLabel htmlFor="managedFullName">Full Name</CFormLabel>
                <CFormInput
                  id="managedFullName"
                  name="fullName"
                  value={editValues.fullName}
                  onChange={handleEditChange}
                  maxLength={100}
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedUsername">Username</CFormLabel>
                <CFormInput
                  id="managedUsername"
                  name="username"
                  value={editValues.username}
                  onChange={handleEditChange}
                  minLength={3}
                  maxLength={32}
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedEmail">Email</CFormLabel>
                <CFormInput
                  id="managedEmail"
                  name="email"
                  type="email"
                  value={editValues.email}
                  onChange={handleEditChange}
                  maxLength={191}
                  required
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedGender">Gender</CFormLabel>
                <CFormSelect
                  id="managedGender"
                  name="gender"
                  value={editValues.gender}
                  onChange={handleEditChange}
                >
                  <option value="">Not specified</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </CFormSelect>
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedPhoneNumber">Phone Number</CFormLabel>
                <CFormInput
                  id="managedPhoneNumber"
                  name="phoneNumber"
                  value={editValues.phoneNumber}
                  onChange={handleEditChange}
                  maxLength={30}
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedAddress">Address</CFormLabel>
                <CFormInput
                  id="managedAddress"
                  name="address"
                  value={editValues.address}
                  onChange={handleEditChange}
                  maxLength={500}
                />
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedRole">Role</CFormLabel>
                <CFormSelect
                  id="managedRole"
                  name="role"
                  value={editValues.role}
                  onChange={handleEditChange}
                >
                  <option value="User">User</option>
                  <option value="Editor">Editor</option>
                  <option value="Admin">Admin</option>
                </CFormSelect>
              </CCol>
              <CCol md={6}>
                <CFormLabel htmlFor="managedActive">Status</CFormLabel>
                <CFormSelect
                  id="managedActive"
                  name="active"
                  value={String(editValues.active)}
                  onChange={handleEditChange}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </CFormSelect>
              </CCol>
            </CRow>
          </CModalBody>
          <CModalFooter>
            <CButton color="secondary" variant="outline" onClick={() => setEditingUser(null)}>
              Cancel
            </CButton>
            <CButton color="primary" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save Changes'}
            </CButton>
          </CModalFooter>
        </CForm>
      </CModal>

      <CModal visible={Boolean(deletingUser)} onClose={() => setDeletingUser(null)}>
        <CModalHeader closeButton>
          <CModalTitle>Delete User</CModalTitle>
        </CModalHeader>
        <CModalBody>
          Delete {deletingUser?.fullName}? This also removes the user&rsquo;s active sessions.
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setDeletingUser(null)}>
            Cancel
          </CButton>
          <CButton color="danger" onClick={handleDelete} disabled={isSaving}>
            {isSaving ? 'Deleting...' : 'Delete User'}
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  )
}

export default UserList
