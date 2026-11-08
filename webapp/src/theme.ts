import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

// Light theme only: Chakra v3 switches to dark only under a `.dark` class, which this app never sets.
const config = defineConfig({
  globalCss: {
    'html, body': { bg: 'gray.50', color: 'gray.900' },
  },
  theme: {
    tokens: {
      fonts: {
        heading: { value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        body: { value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        mono: { value: 'ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace' },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
