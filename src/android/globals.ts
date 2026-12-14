/** What the main code reads from Node's `process`, before any of it runs. */
import { native } from './native'

native('db.closeAll') // a page reload (after an import) reopens the database: close the previous handles
const { resourcesDir } = native<{ resourcesDir: string }>('os.info')
globalThis.process = {
  env: {},
  argv: [],
  platform: 'android',
  resourcesPath: resourcesDir,
} as unknown as NodeJS.Process
