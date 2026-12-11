import type { ReactNode } from 'react'
import type { Kind } from '../contract'
import { DocumentPage, NewDocumentPage } from './DocumentPage'
import { DocumentsPage } from './DocumentsPage'

/** Pages of the Soumissions et factures module: #/documents, #/documents/<id>, #/documents/new/<kind>/<customerId?>. */
export function documentsRoute(path: string): ReactNode | null {
  const [section, id, kind, customerId] = path.split('/')
  if (section !== 'documents') return null
  if (!id) return <DocumentsPage />
  if (id === 'new' && (kind === 'quote' || kind === 'invoice'))
    return <NewDocumentPage key={path} kind={kind satisfies Kind} customerId={customerId ?? null} />
  return <DocumentPage key={id} id={id} />
}
