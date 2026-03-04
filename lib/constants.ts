// ============================================================
// Mapa NCM → descrição legível
// ============================================================
export const NCM_MAP: Record<string, string> = {
  '4202.11': 'Baús/malas (couro)',
  '4202.12': 'Baús/malas (plástico)',
  '4202.19': 'Outros baús',
  '4202.21': 'Bolsas mão (couro)',
  '4202.22': 'Bolsas mão (plástico)',
  '4202.29': 'Outras bolsas',
  '4202.31': 'Art. bolso (couro)',
  '4202.91': 'Outros art. (couro)',
  '4202.92': 'Mochilas',
  '4202.99': 'Outros recipientes',
  '6307.90': 'Necessaires têxteis',
  '7117.19': 'Chaveiros/bijuterias',
}

// ============================================================
// Paleta de cores para avatares
// ============================================================
export const COLORS = [
  '#00e5a0', '#0099ff', '#ff6b35', '#ffa502', '#a55eea',
  '#ff4757', '#2ed573', '#1e90ff', '#ff6348', '#eccc68',
  '#70a1ff', '#ff7675', '#74b9ff', '#fd79a8', '#00cec9',
  '#6c5ce7', '#fdcb6e', '#e17055', '#00b894', '#0984e3',
  '#e84393', '#b2bec3', '#55efc4', '#fab1a0', '#81ecec',
]

// ============================================================
// Chips de filtro NCM
// ============================================================
export const FILTER_CHIPS = [
  { value: 'todos',      label: 'Todos' },
  { value: 'bolsa',      label: 'Bolsas' },
  { value: 'mochila',    label: 'Mochilas' },
  { value: 'necessaire', label: 'Necessaires' },
  { value: 'chaveiro',   label: 'Chaveiros' },
  { value: 'carteira',   label: 'Carteiras' },
  { value: 'ativo',      label: '✅ Ativos' },
  { value: 'inativo',    label: '⛔ Inativos' },
] as const

// ============================================================
// Abas de UF
// ============================================================
export const UF_TABS = [
  { value: 'todos',  label: 'Todos' },
  { value: 'sp',     label: 'São Paulo' },
  { value: 'rj',     label: 'Rio de Janeiro' },
  { value: 'sc',     label: 'Santa Catarina' },
  { value: 'outros', label: 'Outros' },
] as const

// ============================================================
// Colunas ordináveis
// ============================================================
export const SORT_COLUMNS = ['empresa', 'uf', 'status'] as const
export type SortColumn = (typeof SORT_COLUMNS)[number]
