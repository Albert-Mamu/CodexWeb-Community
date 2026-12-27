import React from 'react'

const Dashboard = React.lazy(() => import('./views/dashboard/Dashboard'))
const Profile = React.lazy(() => import('./views/profile/Profile'))
const UserList = React.lazy(() => import('./views/users/UserList'))
const ContentManager = React.lazy(() => import('./views/content/ContentManager'))
const CommentManager = React.lazy(() => import('./views/content/CommentManager'))
const FrontPageSettings = React.lazy(() => import('./views/content/FrontPageSettings'))
const SiteSettings = React.lazy(() => import('./views/content/SiteSettings'))
const IpBlacklist = React.lazy(() => import('./views/security/IpBlacklist'))

export const routes = [
  { path: '/', exact: true, name: 'Home' },
  { path: '/dashboard', name: 'Dashboard', element: Dashboard },
  { path: '/profile', name: 'Profile', element: Profile },
  { path: '/users', name: 'List User', element: UserList },
  { path: '/content', name: 'Content', element: ContentManager },
  { path: '/comments', name: 'Komentar', element: CommentManager },
  { path: '/front-page', name: 'Front-page', element: FrontPageSettings },
  { path: '/site-settings', name: 'Pengaturan situs', element: SiteSettings },
  { path: '/ip-blacklist', name: 'IP Blacklist', element: IpBlacklist },
]

export default routes
