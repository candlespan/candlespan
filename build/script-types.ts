// Usage: node build/script-types.ts, after build/packages.ts. Writes what an IDE knows of a script into packages/scripts/dist/: sdk.d.ts,
// which a script imports, and script-globals.d.ts, the names that it has besides. The large editor gets the same from build/sdk-text.ts.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { globalsText, sdkTypes } from './sdk-text.ts';

const at = (name: string) => fileURLToPath(new URL(`../packages/scripts/dist/${name}`, import.meta.url));

writeFileSync(at('sdk.d.ts'), sdkTypes());
writeFileSync(
  at('script-globals.d.ts'),
  `// All that a script has without an import, for \`types\` in a tsconfig.json with \`noLib\`.
// From TypeScript, Copyright (c) Microsoft Corporation, Apache License 2.0, shortened.
${globalsText()}
`,
);
