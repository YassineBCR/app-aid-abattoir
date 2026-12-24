import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

const inutilisees = ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' }]

export default defineConfig([
  globalIgnores(['dist', 'supabase']),
  {
    files: ['src/**/*.{js,jsx}'],
    extends: [js.configs.recommended, reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaVersion: 'latest', ecmaFeatures: { jsx: true }, sourceType: 'module' },
    },
    rules: { 'no-unused-vars': inutilisees },
  },
  {
    // Un contexte exporte à la fois son fournisseur et son hook
    files: ['src/contexts/*.jsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  { files: ['src/sw.js'], languageOptions: { globals: globals.serviceworker } },
  {
    files: ['api/**/*.js', 'tests/**/*.js', '*.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: { 'no-unused-vars': inutilisees },
  },
])
