import type { Importador } from '@/types'
import type { SortColumn } from '@/lib/constants'

// ─── Filtro chip (NCM / status) ───────────────────────────────────────────────

export function matchChip(imp: Importador, chip: string): boolean {
  switch (chip) {
    case 'todos':      return true
    case 'ativo':      return imp.status === 'ativo'
    case 'inativo':    return imp.status === 'inativo'
    case 'bolsa':      return imp.ncms.some(n => n.startsWith('4202.2'))
    case 'mochila':    return imp.ncms.includes('4202.92')
    case 'necessaire': return imp.ncms.includes('6307.90')
    case 'chaveiro':   return imp.ncms.includes('7117.19')
    case 'carteira':   return imp.ncms.some(n => n.startsWith('4202.3'))
    default:           return true
  }
}

// ─── Filtro aba (UF) ──────────────────────────────────────────────────────────

export function matchTab(imp: Importador, tab: string): boolean {
  switch (tab) {
    case 'todos':  return true
    case 'sp':     return imp.uf === 'SP'
    case 'rj':     return imp.uf === 'RJ'
    case 'sc':     return imp.uf === 'SC'
    case 'outros': return !['SP', 'RJ', 'SC'].includes(imp.uf)
    default:       return true
  }
}

// ─── Filtro busca (texto livre) ───────────────────────────────────────────────

export function matchSearch(imp: Importador, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  return (
    imp.empresa.toLowerCase().includes(q) ||
    imp.cnpj.includes(q) ||
    imp.ncms.join(' ').includes(q) ||
    imp.uf.toLowerCase().includes(q) ||
    imp.cidade.toLowerCase().includes(q)
  )
}

// ─── Pipeline principal ───────────────────────────────────────────────────────

export interface FilterOptions {
  search: string
  chip: string
  tab: string
  sortCol: SortColumn | null
  sortAsc: boolean
}

export function applyFilters(
  importadores: Importador[],
  opts: FilterOptions,
): Importador[] {
  let result = importadores.filter(
    imp =>
      matchSearch(imp, opts.search) &&
      matchChip(imp, opts.chip) &&
      matchTab(imp, opts.tab),
  )

  if (opts.sortCol) {
    const col = opts.sortCol
    result = [...result].sort((a, b) => {
      const va = (a[col] ?? '') as string
      const vb = (b[col] ?? '') as string
      return opts.sortAsc ? va.localeCompare(vb) : vb.localeCompare(va)
    })
  }

  return result
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export function calcStats(importadores: Importador[]) {
  return {
    ativos:       importadores.filter(i => i.status === 'ativo').length,
    ncmsMapeados: new Set(importadores.flatMap(i => i.ncms)).size,
    totalEstoque: importadores.reduce((acc, i) => acc + i.estoque, 0),
  }
}

// ─── Export CSV ───────────────────────────────────────────────────────────────

export function exportToCsv(importadores: Importador[]): void {
  const headers = ['Empresa', 'CNPJ', 'UF', 'Cidade', 'Status', 'Telefone', 'Email', 'NCMs', 'Estoque', 'Responsável']
  const rows = importadores.map(i => [
    i.empresa, i.cnpj, i.uf, i.cidade, i.status,
    i.tel, i.email, i.ncms.join(' | '),
    String(i.estoque), i.responsavel,
  ])
  const csv = [headers, ...rows]
    .map(r => r.map(c => `"${c}"`).join(','))
    .join('\n')

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = 'importadores_ncm.csv'
  a.click()
  URL.revokeObjectURL(url)
}

// ─── CNPJ mask ────────────────────────────────────────────────────────────────

export function maskCnpj(value: string): string {
  let v = value.replace(/\D/g, '')
  v = v.replace(/(\d{2})(\d)/, '$1.$2')
  v = v.replace(/(\d{3})(\d)/, '$1.$2')
  v = v.replace(/(\d{3})(\d)/, '$1/$2')
  v = v.replace(/(\d{4})(\d)/, '$1-$2')
  return v.substring(0, 18)
}

// ─── Factory de novo importador ───────────────────────────────────────────────

export function createImportador(
  partial: Omit<Importador, 'id'>,
  existingIds: number[],
): Importador {
  const id = existingIds.length ? Math.max(...existingIds) + 1 : 1
  return { id, ...partial }
}
