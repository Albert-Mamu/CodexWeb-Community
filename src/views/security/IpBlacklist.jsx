import React, { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  CAlert,
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CSpinner,
  CTable,
  CTableBody,
  CTableDataCell,
  CTableHead,
  CTableHeaderCell,
  CTableRow,
} from '@coreui/react'
import { useAuth } from '../../context/AuthContext'
import { getIpBlacklist, makeIpPermanent, removeIpBlock } from '../../utils/adminIpBlacklist'

const IpBlacklist = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const [blocks, setBlocks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [busyIp, setBusyIp] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refreshBlocks = useCallback(async () => {
    const result = await getIpBlacklist()
    setBlocks(result.blocks)
  }, [])

  useEffect(() => {
    if (isAuthLoading || user?.role?.toLowerCase() !== 'admin') return undefined

    let isMounted = true
    getIpBlacklist()
      .then((result) => {
        if (isMounted) setBlocks(result.blocks)
      })
      .catch((loadError) => {
        if (isMounted) setError(loadError.message)
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [isAuthLoading, user])

  const runAction = async (ipAddress, action) => {
    setError('')
    setNotice('')
    setBusyIp(ipAddress)
    try {
      const result = await action(ipAddress)
      setNotice(result.message)
      await refreshBlocks()
    } catch (actionError) {
      setError(actionError.message)
    } finally {
      setBusyIp('')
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
        state={{ message: 'Silakan masuk untuk melihat manajemen IP.' }}
      />
    )
  }

  if (user.role?.toLowerCase() !== 'admin') {
    return (
      <CAlert color="danger" role="alert">
        Hanya administrator yang dapat mengelola daftar IP yang diblokir.
      </CAlert>
    )
  }

  return (
    <CCard className="mb-4">
      <CCardHeader>
        <strong>Manajemen IP Blacklist</strong>
      </CCardHeader>
      <CCardBody>
        <p className="text-body-secondary">
          IP diblokir sementara setelah 5 kali gagal login dalam satu jam. Anda dapat mengubahnya
          menjadi blacklist permanen atau menghapus blokir.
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
        {isLoading ? (
          <div className="py-4 text-center">
            <CSpinner color="primary" />
          </div>
        ) : (
          <div className="table-responsive">
            <CTable hover align="middle">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell scope="col">Alamat IP</CTableHeaderCell>
                  <CTableHeaderCell scope="col">Status</CTableHeaderCell>
                  <CTableHeaderCell scope="col">Berakhir</CTableHeaderCell>
                  <CTableHeaderCell scope="col">Diblokir sejak</CTableHeaderCell>
                  <CTableHeaderCell scope="col">Tindakan</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {blocks.map((block) => (
                  <CTableRow key={block.ipAddress}>
                    <CTableDataCell>{block.ipAddress}</CTableDataCell>
                    <CTableDataCell>
                      <CBadge color={block.permanent ? 'danger' : 'warning'}>
                        {block.permanent ? 'Permanen' : 'Sementara'}
                      </CBadge>
                    </CTableDataCell>
                    <CTableDataCell>
                      {block.permanent
                        ? 'Tidak berakhir'
                        : new Date(block.expiresAt).toLocaleString('id-ID')}
                    </CTableDataCell>
                    <CTableDataCell>
                      {block.createdAt ? new Date(block.createdAt).toLocaleString('id-ID') : '—'}
                    </CTableDataCell>
                    <CTableDataCell>
                      <div className="d-flex flex-wrap gap-2">
                        {!block.permanent && (
                          <CButton
                            size="sm"
                            color="danger"
                            variant="outline"
                            disabled={Boolean(busyIp)}
                            onClick={() => runAction(block.ipAddress, makeIpPermanent)}
                          >
                            Jadikan permanen
                          </CButton>
                        )}
                        <CButton
                          size="sm"
                          color="secondary"
                          variant="outline"
                          disabled={Boolean(busyIp)}
                          onClick={() => runAction(block.ipAddress, removeIpBlock)}
                        >
                          Hapus blokir
                        </CButton>
                      </div>
                    </CTableDataCell>
                  </CTableRow>
                ))}
                {blocks.length === 0 && (
                  <CTableRow>
                    <CTableDataCell colSpan={5} className="text-center text-body-secondary">
                      Tidak ada IP yang sedang diblokir.
                    </CTableDataCell>
                  </CTableRow>
                )}
              </CTableBody>
            </CTable>
          </div>
        )}
      </CCardBody>
    </CCard>
  )
}

export default IpBlacklist
