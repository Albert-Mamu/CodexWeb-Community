/**
 * AppSidebar Component
 *
 * Collapsible navigation sidebar with branding, menu items, and toggle controls.
 *
 * Features:
 * - Redux-controlled visibility state
 * - Unfoldable/narrow mode for more screen space
 * - Brand logo with full and narrow variants
 * - Close button for mobile devices
 * - Footer with toggle button
 * - Dark color scheme
 * - Fixed positioning
 *
 * @component
 * @example
 * return (
 *   <AppSidebar />
 * )
 */

import React from 'react'
import { useSelector, useDispatch } from 'react-redux'

import {
  CCloseButton,
  CSidebar,
  CSidebarBrand,
  CSidebarFooter,
  CSidebarHeader,
  CSidebarToggler,
} from '@coreui/react'
import { AppSidebarNav } from './AppSidebarNav'
import { useAuth } from '../context/AuthContext'
import { useSiteBranding } from '../context/SiteBrandingContext'
import { getPublicSiteMediaUrl } from '../utils/cms'

// sidebar nav config
import navigation from '../_nav'

/**
 * AppSidebar functional component
 *
 * Manages sidebar state with Redux:
 * - sidebarShow: Controls sidebar visibility
 * - sidebarUnfoldable: Controls narrow/wide mode
 *
 * Renders navigation from _nav.js configuration file.
 * Memoized to prevent unnecessary re-renders.
 *
 * @returns {React.ReactElement} Sidebar with navigation
 */
const AppSidebar = () => {
  const dispatch = useDispatch()
  const unfoldable = useSelector((state) => state.sidebarUnfoldable)
  const sidebarShow = useSelector((state) => state.sidebarShow)
  const { user, isLoading } = useAuth()
  const { siteSettings } = useSiteBranding()
  const visibleNavigation = navigation
    .filter((item) => !item.adminOnly || (!isLoading && user?.role?.toLowerCase() === 'admin'))
    .map((item) => {
      const visibleItem = { ...item }
      delete visibleItem.adminOnly
      return visibleItem
    })

  return (
    <CSidebar
      className="border-end"
      colorScheme="dark"
      position="fixed"
      unfoldable={unfoldable}
      visible={sidebarShow}
      onVisibleChange={(visible) => {
        dispatch({ type: 'set', sidebarShow: visible })
      }}
    >
      <CSidebarHeader className="border-bottom">
        <CSidebarBrand to="/">
          {siteSettings.logoMediaId ? (
            <>
              <img
                className="sidebar-brand-full"
                src={getPublicSiteMediaUrl(siteSettings.logoMediaId)}
                alt={siteSettings.siteName}
                height={32}
                style={{ maxWidth: '100%', objectFit: 'contain' }}
              />
              <img
                className="sidebar-brand-narrow"
                src={getPublicSiteMediaUrl(siteSettings.logoMediaId)}
                alt={siteSettings.siteName}
                width={32}
                height={32}
                style={{ objectFit: 'contain' }}
              />
            </>
          ) : (
            <>
              <span className="sidebar-brand-full d-inline-flex align-items-center gap-2">
                <img
                  src="/codexweb.png"
                  alt=""
                  width={32}
                  height={32}
                  style={{ objectFit: 'contain' }}
                />
                <span>{siteSettings.siteName || 'CodexWeb'}</span>
              </span>
              <img
                className="sidebar-brand-narrow"
                src="/codexweb.png"
                alt={siteSettings.siteName || 'CodexWeb'}
                width={32}
                height={32}
                style={{ objectFit: 'contain' }}
              />
            </>
          )}
        </CSidebarBrand>
        <CCloseButton
          className="d-lg-none"
          dark
          onClick={() => dispatch({ type: 'set', sidebarShow: false })}
        />
      </CSidebarHeader>
      <AppSidebarNav items={visibleNavigation} />
      <CSidebarFooter className="border-top d-none d-lg-flex">
        <CSidebarToggler
          onClick={() => dispatch({ type: 'set', sidebarUnfoldable: !unfoldable })}
        />
      </CSidebarFooter>
    </CSidebar>
  )
}

export default React.memo(AppSidebar)
