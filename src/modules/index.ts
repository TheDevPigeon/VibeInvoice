// The module registry: one line per module. Imported by the main process and by the UI.
import { register } from '../core/registry'
import { customersModule } from './customers/module'
import { servicesModule } from './services/module'

register(customersModule)
register(servicesModule)
