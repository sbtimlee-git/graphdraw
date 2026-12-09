/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_ENGINE?: 'http' | 'pyodide'
  readonly VITE_API_BASE?: string
}
