import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'wxt'

const flags = new URL('./node_modules/country-flag-icons/3x2/', import.meta.url)

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  imports: false,
  manifest: {
    name: 'Flagpost',
    permissions: ['storage'],
    web_accessible_resources: [
      { resources: ['flags/*.svg'], matches: ['https://x.com/*'] },
    ],
  },
  hooks: {
    'build:before': () => {
      if (!process.env['WXT_X_BEARER_TOKEN']) {
        throw new Error(
          'WXT_X_BEARER_TOKEN is missing. Copy .env.example to .env and fill it in.'
        )
      }
    },
    'build:publicAssets': (_, files) => {
      for (const name of readdirSync(flags)) {
        if (/^[A-Z]{2}\.svg$/.test(name)) {
          files.push({
            absoluteSrc: fileURLToPath(new URL(name, flags)),
            relativeDest: `flags/${name}`,
          })
        }
      }
    },
  },
  webExt: {
    binaries: process.env['CHROMIUM_PATH']
      ? { chrome: process.env['CHROMIUM_PATH'] }
      : {},
    startUrls: ['https://x.com/home'],
  },
})
