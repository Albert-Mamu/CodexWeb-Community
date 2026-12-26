import React from 'react'
import { CFooter } from '@coreui/react'

const AppFooter = () => {
  return (
    <CFooter className="px-4">
      <div>
        <a href="https://ingeninnovationtech.com" target="_blank" rel="noopener noreferrer">
          CodexWeb
        </a>
        <span className="ms-1">&copy; 2026 Albert Sandro Mamu.</span>
      </div>
      <div className="ms-auto">
        <a href="mailto:ingeninnovationtech@ingeninnovationtech.com">
          ingeninnovationtech@ingeninnovationtech.com
        </a>
      </div>
    </CFooter>
  )
}

export default React.memo(AppFooter)
