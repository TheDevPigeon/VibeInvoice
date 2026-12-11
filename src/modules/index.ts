// The module registry: one line per module. Imported by the main process and by the UI.
import { register } from '../core/registry'
import { customersModule } from './customers/module'
import { invoicingModule } from './invoicing/module'
import { paymentsModule } from './payments/module'
import { servicesModule } from './services/module'

register(customersModule)
register(invoicingModule)
register(paymentsModule)
register(servicesModule)
