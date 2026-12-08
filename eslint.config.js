import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules"] },

  // Застосунок: TypeScript + React.
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
          // Файли shadcn/ui за конвенцією експортують компонент і поруч хук/варіанти стилів.
          // Список явний: новий ненульовий експорт має бути доданий свідомо.
          allowExportNames: [
            "useConsent",
            "useAltPaths",
            "useFormField",
            "useSidebar",
            "navigationMenuTriggerStyle",
            "toast",
            "badgeVariants",
            "buttonVariants",
            "toggleVariants",
          ],
        },
      ],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },

  // Node-конфіги й скрипти: звичайний JS, без TypeScript-правил
  // (їхні варіанти не призначені для .js і падають на нових версіях ESLint).
  {
    files: ["**/*.{js,mjs}", "scripts/**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
