import type { ReactNode } from 'react'
import { PackagePage } from './PackagePage'
import { ServicePage } from './ServicePage'
import { ServicesPage } from './ServicesPage'

/** Pages of the Services module, by hash path. */
export function servicesRoute(path: string): ReactNode | null {
  const [section, id] = path.split('/')
  if (section === 'services') return id ? <ServicePage key={id} id={id} /> : <ServicesPage />
  if (section === 'packages' && id) return <PackagePage key={id} id={id} />
  return null
}
