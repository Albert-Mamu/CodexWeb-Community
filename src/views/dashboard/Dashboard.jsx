import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  CAlert,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CProgress,
  CRow,
  CSpinner,
} from '@coreui/react'
import { useAuth } from '../../context/AuthContext'
import { getDashboardMetrics } from '../../utils/dashboard'

const REFRESH_INTERVAL = 15_000
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']

const formatBytes = (value) => {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value === 0) return '0 B'
  const unitIndex = Math.min(Math.floor(Math.log(value) / Math.log(1024)), BYTE_UNITS.length - 1)
  return `${(value / 1024 ** unitIndex).toFixed(unitIndex === 0 ? 0 : 1)} ${BYTE_UNITS[unitIndex]}`
}

const UsageCard = ({ title, scope, usedBytes, availableBytes, totalBytes, color }) => {
  const usedPercent = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0

  return (
    <CCard className="h-100">
      <CCardHeader>{title}</CCardHeader>
      <CCardBody>
        <div className="fs-4 fw-semibold">{formatBytes(usedBytes)}</div>
        <div className="text-body-secondary mb-3">
          {scope ? `${scope} · ` : 'Total '}
          {formatBytes(totalBytes)}
        </div>
        <CProgress className="mb-3" color={color} value={usedPercent} />
        <div className="d-flex justify-content-between small">
          <span>Terpakai {usedPercent}%</span>
          <span>Tersedia {formatBytes(availableBytes)}</span>
        </div>
      </CCardBody>
    </CCard>
  )
}

const Dashboard = () => {
  const { user, isLoading: isAuthLoading, loadError: authError } = useAuth()
  const [metrics, setMetrics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const role = user?.role?.toLowerCase()
  const isAdmin = role === 'admin'

  useEffect(() => {
    if (isAuthLoading || !user) return undefined

    let isMounted = true
    const loadMetrics = async () => {
      try {
        const result = await getDashboardMetrics()
        if (isMounted) {
          setMetrics(result)
          setError('')
        }
      } catch (loadError) {
        if (isMounted) setError(loadError.message)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    loadMetrics()
    const intervalId = setInterval(loadMetrics, REFRESH_INTERVAL)
    return () => {
      isMounted = false
      clearInterval(intervalId)
    }
  }, [isAuthLoading, user])

  useEffect(() => {
    const intervalId = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(intervalId)
  }, [])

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

  const currentTimeCard = (
    <CCol sm={6} xl={4} className="mb-3">
      <CCard className="h-100">
        <CCardHeader>Tanggal &amp; Waktu Saat Ini</CCardHeader>
        <CCardBody>
          <div className="fs-5 fw-semibold">
            {new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(new Date(now))}
          </div>
          <div className="fs-4 text-body-secondary">
            {new Intl.DateTimeFormat('id-ID', { timeStyle: 'medium' }).format(new Date(now))}
          </div>
        </CCardBody>
      </CCard>
    </CCol>
  )

  if (loading && !metrics) {
    return (
      <>
        <CRow className="mb-4">{currentTimeCard}</CRow>
        <div className="py-4 text-center">
          <CSpinner color="primary" />
        </div>
      </>
    )
  }

  return (
    <>
      {error && (
        <CAlert color="danger" role="alert">
          {error}
        </CAlert>
      )}
      <CRow className="mb-4">
        {currentTimeCard}
        {isAdmin && metrics?.system && (
          <>
            <CCol sm={6} xl={4} className="mb-3">
              <UsageCard
                title="RAM"
                usedBytes={metrics.system.memory.usedBytes}
                availableBytes={metrics.system.memory.availableBytes}
                totalBytes={metrics.system.memory.totalBytes}
                color="info"
              />
            </CCol>
            <CCol sm={6} xl={4} className="mb-3">
              <UsageCard
                title="Harddisk"
                scope={metrics.system.disk.scope}
                usedBytes={metrics.system.disk.usedBytes}
                availableBytes={metrics.system.disk.availableBytes}
                totalBytes={metrics.system.disk.totalBytes}
                color="warning"
              />
            </CCol>
            <CCol sm={6} xl={4} className="mb-3">
              <CCard className="h-100">
                <CCardHeader>User Terdaftar</CCardHeader>
                <CCardBody className="fs-2 fw-semibold">
                  {metrics.counts.registeredUsers.toLocaleString('id-ID')}
                </CCardBody>
              </CCard>
            </CCol>
          </>
        )}
        <CCol sm={6} xl={4} className="mb-3">
          <CCard className="h-100">
            <CCardHeader>Artikel Terpublish</CCardHeader>
            <CCardBody className="fs-2 fw-semibold">
              {metrics?.counts?.publishedArticles?.toLocaleString('id-ID') ?? '—'}
              {!isAdmin && (
                <div className="small fw-normal text-body-secondary">Artikel milik Anda</div>
              )}
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>
    </>
  )
}

export default Dashboard
