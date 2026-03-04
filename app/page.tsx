/**
 * app/page.tsx  —  Server Component (gerado estaticamente no build)
 *
 * No static export (output: 'export'), este componente roda apenas
 * em build-time. Os dados são lidos do arquivo JSON local e passados
 * como props para o Client Component interativo.
 */

import importadoresData from '@/data/importadores.json'
import type { Importador } from '@/types'
import { Dashboard } from '@/components/Dashboard'

export const dynamic = 'force-static'

export default function HomePage() {
  const importadores = importadoresData as Importador[]
  return <Dashboard initialData={importadores} />
}
