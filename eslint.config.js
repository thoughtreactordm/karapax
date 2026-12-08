import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import vue from 'eslint-plugin-vue';
import unusedImports from 'eslint-plugin-unused-imports';

export default tseslint.config(
    {
        ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**'],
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
        plugins: { 'unused-imports': unusedImports },
        rules: {
            'unused-imports/no-unused-imports': 'error',
            '@typescript-eslint/no-unused-vars': [
                'error',
                {
                    args: 'none',
                    caughtErrors: 'none',
                    varsIgnorePattern: '^_',
                    ignoreRestSiblings: true,
                },
            ],
            '@typescript-eslint/consistent-type-imports': [
                'error',
                { fixStyle: 'separate-type-imports' },
            ],
        },
    },
    {
        // Inherited upstream code: these patterns are pervasive and are
        // tightened file by file as code is rewritten, not in one sweep.
        files: ['packages/{core,vue}/src/**/*.{ts,vue}'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/no-namespace': 'off',
            '@typescript-eslint/no-empty-object-type': 'off',
            '@typescript-eslint/no-unsafe-function-type': 'off',
            '@typescript-eslint/no-unused-expressions': 'off',
            'no-case-declarations': 'off',
            'prefer-const': 'off',
        },
    },
    {
        // Inherited test fixtures keep many unused locals for readability.
        files: ['packages/{core,vue}/src/__tests__/**/*.ts'],
        rules: {
            'vue/require-prop-types': 'off',
            'vue/one-component-per-file': 'off',
            '@typescript-eslint/no-unused-vars': 'off',
            'prefer-const': 'off',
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
