import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['out', 'release', 'node_modules', 'src/main/db/migrations'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
)
