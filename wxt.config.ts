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
    // Fixes the id, which an unpacked extension otherwise gets from its path.
    // The settings belong to the id. This is only a public key.
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAsf7DKj3rzX+CAleBE7ieXY/W/KLaLyRqS9daM4zhFj5s5b/qlOItZ5KgtYT0eTDoCVQsDYS09qVvcDDgcRmX3Gijq6gM25ZZKKBFaupu0gRksmD6ETkRAqMXV7l/JbxN+r/ME5w2oSLXQGP1dZ6HYz/B5F+LGXdY844u9qxhewxTATNJJPGNenGCg4VAHzJxMSE82N/MhpE2iso1y2nBpv3qhl4oHAYkwz46KCx3WH0kyKpahwJjOTPCw9SFkRC2F0B12Y9XJgkJK1wK423xi3ZsK1Nj8+H4u5abclRArCduPFqVH71qoQNt/C7qJtuZIKMtVZHQAa3cI/uJl58C3QIDAQAB',
    permissions: ['storage'],
    web_accessible_resources: [
      { resources: ['flags/*.svg'], matches: ['https://x.com/*'] },
    ],
  },
  hooks: {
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
