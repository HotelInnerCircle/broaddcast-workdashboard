import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const eslintConfig = [
  // Generated output, native shells and vendored assets: nothing in them is ours to lint.
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "dist/**",
      "android/**",
      "ios/**",
      "electron/**",
      "public/**",
      ".dev/**",
      "next-env.d.ts",
    ],
  },
  ...coreWebVitals,
  ...typescript,
  {
    rules: {
      // The codebase narrows Mongoose `lean()` results by assertion on purpose -
      // its lean types are too loose to do otherwise - so `any` is a warning to
      // notice in review, not an error that blocks the build.
      "@typescript-eslint/no-explicit-any": "warn",
      /*
       * The React Compiler-era hooks rules arrived with eslint-config-next 16
       * and flag the fetch-in-effect / setState-on-load pattern this app is
       * written in. They are advice about a future compiler, not bugs today:
       * keep them visible as warnings, not as a wall of errors.
       */
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/incompatible-library": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  {
    // The Electron shell is CommonJS by necessity: Electron's main process
    // loads these with require(), not as ES modules.
    files: ["desktop/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];

export default eslintConfig;
