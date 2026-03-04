/**
 * api.ts — helpers de navegação para APIs externas
 *
 * Como o projeto usa static export (GitHub Pages), chamadas fetch
 * diretas para APIs externas são bloqueadas por CORS.
 * A estratégia adotada é abrir as consultas em nova aba.
 */

import type { BrasilApiNcmResponse } from '@/types'

export function openBrasilApiCnpj(cnpj: string): void {
  const clean = cnpj.replace(/\D/g, '')
  window.open(`https://brasilapi.com.br/api/cnpj/v1/${clean}`, '_blank')
}

export function openReceitaWS(cnpj: string): void {
  const clean = cnpj.replace(/\D/g, '')
  window.open(`https://receitaws.com.br/v1/cnpj/${clean}`, '_blank')
}

export function openBrasilApiNcm(ncm: string): void {
  const clean = ncm.replace(/\./g, '').replace(/\D/g, '')
  window.open(`https://brasilapi.com.br/api/ncm/v1/${clean}`, '_blank')
}

export function formatCnpj(cnpj: string): string {
  const c = cnpj.replace(/\D/g, '').padStart(14, '0')
  return `${c.slice(0,2)}.${c.slice(2,5)}.${c.slice(5,8)}/${c.slice(8,12)}-${c.slice(12,14)}`
}

export async function fetchNcm(ncm: string): Promise<BrasilApiNcmResponse | null> {
  const clean = ncm.replace(/\./g, '').replace(/\D/g, '')
  if (!clean) return null
  try {
    const res = await fetch(`https://brasilapi.com.br/api/ncm/v1/${clean}`, { cache: 'force-cache' })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}
