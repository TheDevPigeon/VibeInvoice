// The module registry: one line per module. Imported by the main process and by the UI.
import { register } from '../core/registry'
import { customersModule } from './customers/module'

register(customersModule)
