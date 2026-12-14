/** node:os: the phone's name (Réglages → À propos du téléphone) names this device in the sync folder. */
import { native } from '../native'

const info = () => native<{ deviceName: string; cacheDir: string }>('os.info')
export const hostname = () => info().deviceName
export const tmpdir = () => info().cacheDir
export default { hostname, tmpdir }
