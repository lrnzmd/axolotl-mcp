import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist', 'node_modules', 'release'] },
  { files: ['**/*.{ts,mjs}'], languageOptions: { globals: globals.node } },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  {
    files: ['src/**/*.ts'],
    // stdout è il canale del protocollo MCP: una console.log lo romperebbe
    rules: { 'no-console': ['error', { allow: ['error'] }] },
  },
];
