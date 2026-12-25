import js from '@eslint/js'
import ts from 'typescript-eslint'
export default ts.config(
  { ignores: ['**/dist/**', 'coverage/**', '**/migrations/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: {
        process: 'readonly',
        fetch: 'readonly',
        console: 'readonly',
        AbortSignal: 'readonly',
      },
    },
  },
)
