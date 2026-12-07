import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'scripts/**/*', 'netlify/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
