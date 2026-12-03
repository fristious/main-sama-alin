// ESLint (flat config): aturan dasar yang menangkap bug, bukan gaya. Jalankan: npm run lint
import js from "@eslint/js";
import globals from "globals";

// nama global antar skrip public/ (lihat types/web.d.ts)
const SHARED = Object.fromEntries(
  ["Phaser", "FruitGame", "RaceGame", "ThrowGame", "BlowGame", "GardenGame", "DanceGame", "Paint", "Puzzle", "Letters", "emo", "setEmo", "escHtml", "alinSrc", "alinImg", "alinPreload", "setAlin", "AlinAnim"].map((n) => [n, "readonly"]),
);

export default [
  { ignores: ["node_modules/", "public/vendor/", "assets/", "tools/"] },
  js.configs.recommended,
  {
    files: ["server.js", "game/**/*.js", "eslint.config.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: globals.node },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: { ...globals.browser, ...SHARED } },
  },
  {
    rules: {
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
];
