import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

// Light theme only: Chakra v3 switches to dark only under a `.dark` class, which this app never sets.
const config = defineConfig({
  globalCss: {
    'html, body': { bg: 'gray.200', color: 'gray.900' },
  },
  theme: {
    tokens: {
      fonts: {
        heading: { value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        body: { value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
        mono: { value: 'ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace' },
      },
    },
    // One step darker than Chakra's light defaults, so borders, tracks and muted text stand out.
    semanticTokens: {
      colors: {
        bg: {
          subtle: { value: { _light: '{colors.gray.100}' } },
          muted: { value: { _light: '{colors.gray.200}' } },
          emphasized: { value: { _light: '{colors.gray.300}' } },
        },
        border: {
          DEFAULT: { value: { _light: '{colors.gray.300}' } },
          muted: { value: { _light: '{colors.gray.200}' } },
          emphasized: { value: { _light: '{colors.gray.400}' } },
        },
        fg: {
          muted: { value: { _light: '{colors.gray.700}' } },
          subtle: { value: { _light: '{colors.gray.500}' } },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
