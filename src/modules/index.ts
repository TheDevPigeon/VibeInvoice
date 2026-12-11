// The module registry: one line per module. Imported by the main process and by the UI.
import { register } from '../core/registry'
import { appointmentsModule } from './appointments/module'
import { customersModule } from './customers/module'
import { dashboardModule } from './dashboard/module'
import { expensesModule } from './expenses/module'
import { invoicingModule } from './invoicing/module'
import { paymentsModule } from './payments/module'
import { servicesModule } from './services/module'

register(appointmentsModule)
register(customersModule)
register(dashboardModule)
register(expensesModule)
register(invoicingModule)
register(paymentsModule)
register(servicesModule)
