import path from 'node:path'

import { build } from 'wxt'

/** Builds the extension once for all files that load it into a browser. */
export const setup = async () => {
  await build({
    root: path.resolve(import.meta.dirname, '..'),
    outDirTemplate: 'test',
  })
}
