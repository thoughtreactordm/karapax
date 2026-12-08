import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import vue from 'eslint-plugin-vue';

export default tseslint.config(
    {
        // upstream/ is the untouched provenance import; it is never linted.
        ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', 'upstream/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    ...vue.configs['flat/recommended'],
    {
        rules: { 'vue/html-indent': ['warn', 4] },
    },
    {
        languageOptions: {
            globals: { ...globals.browser },
        },
    },
    {
        files: ['**/*.vue'],
        languageOptions: {
            parserOptions: { parser: tseslint.parser },
        },
    },
    {
        files: ['**/*.config.{js,ts}'],
        languageOptions: {
            globals: { ...globals.node },
        },
    }
);
