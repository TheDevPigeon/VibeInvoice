import type { ReactNode } from 'react'
import { CustomerPage } from './CustomerPage'
import { CustomersPage } from './CustomersPage'
import { VehiclePage } from './VehiclePage'

/** Pages of the Clients module, by hash path. */
export function customersRoute(path: string): ReactNode | null {
  const [section, id] = path.split('/')
  if (section === 'customers') return id ? <CustomerPage key={id} id={id} /> : <CustomersPage />
  if (section === 'vehicles' && id) return <VehiclePage key={id} id={id} />
  return null
}
