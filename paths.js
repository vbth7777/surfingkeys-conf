import os from "os"
import path from "path"
import { fileURLToPath } from "url"

const getConfigHome = () => {
  if (process.platform === "win32") {
    return process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support")
  }
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config")
}

const gulpfilePath = fileURLToPath(import.meta.url)

const paths = {
  assets: "assets",
  buildDir: "build/",
  confPrivExample: "conf.priv.example.js",
  dirname: path.dirname(gulpfilePath),
  favicons: "assets/favicons",
  faviconsManifest: "favicons.json",
  gulpfile: path.basename(gulpfilePath),
  installDir: getConfigHome(),
  srcDir: "src",
  output: "surfingkeys.js",
  pkgJson: "package.json",
  readme: "README.tmpl.md",
  readmeOut: "README.md",
  screenshots: "assets/screenshots",

  sources: {
    api: "api.js",
    actions: "actions.js",
    conf: "conf.js",
    confPriv: "conf.priv.js",
    entrypoint: "index.js",
    keys: "keys.js",
    searchEngines: "search-engines.js",
    util: "util.js",
  },
}

export default paths

export const getPath = (...f) => path.join(paths.dirname, ...f)
export const getSrcPath = (...s) => getPath(paths.srcDir, ...s)
