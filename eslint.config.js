import globals from "globals";

const noopRule = { create: () => ({}) };

export default [
  {
    ignores: ["dist/**", "native-www/**", "ios/**", "android/**", "node_modules/**", "api/node_modules/**"],
  },
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        ...globals.browser,
        ...globals.es2021,
      },
    },
    plugins: {
      "react-hooks": {
        rules: {
          "exhaustive-deps": noopRule,
        },
      },
    },
    linterOptions: {
      reportUnusedDisableDirectives: "off",
    },
    rules: {
      "no-undef": "error",
    },
  },
  {
    files: ["src/lib/turnstile.js", "src/lib/turnstile.test.js"],
    languageOptions: {
      globals: {
        process: "readonly",
      },
    },
  },
  {
    files: ["src/**/*.test.js", "eslint.config.js", "vite.config.js"],
    languageOptions: {
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-undef": "error",
    },
  },
];
