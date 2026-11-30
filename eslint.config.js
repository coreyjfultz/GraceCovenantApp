// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/*', 'content/registry.ts'],
  },
  {
    rules: {
      // Screens load data in effects and reset their loading state there — the intended pattern here.
      'react-hooks/set-state-in-effect': 'off',
      // expo-notifications re-exports AndroidImportance in a way this rule can't follow (TypeScript checks it).
      'import/namespace': 'off',
    },
  },
]);
