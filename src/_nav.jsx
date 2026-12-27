import React from 'react'
import CIcon from '@coreui/icons-react'
import {
  cilDescription,
  cilImagePlus,
  cilNotes,
  cilSettings,
  cilSpeedometer,
  cilUser,
} from '@coreui/icons'
import { CNavItem, CNavTitle } from '@coreui/react'

const _nav = [
  {
    component: CNavItem,
    name: 'Dashboard',
    to: '/dashboard',
    icon: <CIcon icon={cilSpeedometer} customClassName="nav-icon" />,
  },
  {
    component: CNavTitle,
    name: 'CMS',
  },
  {
    component: CNavItem,
    name: 'Content',
    to: '/content',
    icon: <CIcon icon={cilDescription} customClassName="nav-icon" />,
  },
  {
    component: CNavItem,
    name: 'Komentar',
    to: '/comments',
    icon: <CIcon icon={cilNotes} customClassName="nav-icon" />,
  },
  {
    component: CNavItem,
    name: 'Front-page',
    to: '/front-page',
    icon: <CIcon icon={cilImagePlus} customClassName="nav-icon" />,
    adminOnly: true,
  },
  {
    component: CNavItem,
    name: 'Pengaturan situs',
    to: '/site-settings',
    icon: <CIcon icon={cilSettings} customClassName="nav-icon" />,
    adminOnly: true,
  },
  {
    component: CNavTitle,
    name: 'Account',
  },
  {
    component: CNavItem,
    name: 'Profile',
    to: '/profile',
    icon: <CIcon icon={cilUser} customClassName="nav-icon" />,
  },
  {
    component: CNavItem,
    name: 'List User',
    to: '/users',
    icon: <CIcon icon={cilNotes} customClassName="nav-icon" />,
    adminOnly: true,
  },
  {
    component: CNavItem,
    name: 'IP Blacklist',
    to: '/ip-blacklist',
    icon: <CIcon icon={cilSettings} customClassName="nav-icon" />,
    adminOnly: true,
  },
]

export default _nav
