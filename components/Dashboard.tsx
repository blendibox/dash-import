'use client'

import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import type { Importador, Status } from '@/types'
import type { SortColumn } from '@/lib/constants'
import { FILTER_CHIPS, UF_TABS, NCM_MAP, COLORS } from '@/lib/constants'
import { applyFilters, calcStats, exportToCsv, maskCnpj, createImportador } from '@/lib/filters'
import { openReceitaWS, openBrasilApiNcm } from '@/lib/api'
import styles from './Dashboard.module.css'

interface Props {
  initialData: Importador[]
}

const AVATAR_GRADIENTS = [
  'linear-gradient(195deg,#ec407a,#d81b60)',
  'linear-gradient(195deg,#49a3f1,#1A73E8)',
  'linear-gradient(195deg,#66BB6A,#43A047)',
  'linear-gradient(195deg,#FFA726,#FB8C00)',
  'linear-gradient(195deg,#26c6da,#00acc1)',
  'linear-gradient(195deg,#ab47bc,#8e24aa)',
  'linear-gradient(195deg,#ef5350,#e53935)',
  'linear-gradient(195deg,#747b8a,#495361)',
]

// ─── Detecta se string é um CNPJ (aceita com ou sem máscara) ─────────────────
function isCnpj(value: string): boolean {
  return value.replace(/\D/g, '').length === 14
}

// ─── Converte resposta ReceitaWS → Importador ────────────────────────────────
function receitaWSToImportador(data: ReceitaWSData, id: number): Importador {
  const situacaoRaw = data.situacao ?? ''
  const status: Status =
    situacaoRaw.toUpperCase() === 'ATIVA'    ? 'ativo'   :
    situacaoRaw.toUpperCase() === 'SUSPENSA' ? 'pendente': 'inativo'

  // Formata CEP: "13181530" → "13181-530"  (ReceitaWS já vem "13.181-530")
  const formatCep = (cep: string) => {
    const d = (cep ?? '').replace(/\D/g, '')
    return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : cep
  }

  return {
    id,
    empresa:     data.nome ?? 'Não informado',
    cnpj:        data.cnpj ?? '',
    uf:          data.uf ?? '',
    cidade:      data.municipio ?? '',
    status,
    tel:         data.telefone ?? '',
    email:       data.email ?? '',
    site:        '',
    ncms:        data.atividade_principal?.map(a => a.code).filter(Boolean) ?? [],
    estoque:     0,
    responsavel: data.qsa?.[0]?.nome ?? 'Não informado',

    // Campos extras
    fantasia:          data.fantasia ?? '',
    logradouro:        data.logradouro ?? '',
    numero:            data.numero ?? '',
    complemento:       data.complemento ?? '',
    bairro:            data.bairro ?? '',
    cep:               formatCep(data.cep ?? ''),
    natureza_juridica: data.natureza_juridica ?? '',
    porte:             data.porte ?? '',
    capital_social:    data.capital_social
      ? `R$ ${Number(data.capital_social).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
      : '',
    abertura:          data.abertura ?? '',
    situacao:          situacaoRaw,
    cnae_principal:    data.atividade_principal?.[0]?.text ?? '',
    socios:            data.qsa?.map(s => `${s.nome} (${s.qual})`).filter(Boolean) ?? [],
  }
}

// ─── Tipo da resposta ReceitaWS ───────────────────────────────────────────────
interface ReceitaWSData {
  status:             string
  nome:               string
  fantasia:           string
  cnpj:               string
  tipo:               string
  porte:              string
  abertura:           string
  situacao:           string
  data_situacao:      string
  natureza_juridica:  string
  logradouro:         string
  numero:             string
  complemento:        string
  cep:                string
  bairro:             string
  municipio:          string
  uf:                 string
  email:              string
  telefone:           string
  capital_social:     string
  atividade_principal: Array<{ code: string; text: string }>
  atividades_secundarias: Array<{ code: string; text: string }>
  qsa:                Array<{ nome: string; qual: string }>
  simples?:           { optante: boolean }
  simei?:             { optante: boolean }
}

export function Dashboard({ initialData }: Props) {
  const [importadores, setImportadores] = useState<Importador[]>(initialData)

  const [search, setSearch]   = useState('')
  const [chip, setChip]       = useState('todos')
  const [tab, setTab]         = useState('todos')
  const [sortCol, setSortCol] = useState<SortColumn | null>(null)
  const [sortAsc, setSortAsc] = useState(true)

  // Estado da busca por CNPJ via API
  const [cnpjSearching, setCnpjSearching] = useState(false)
  const [cnpjResult, setCnpjResult]       = useState<Importador | null>(null)
  const [cnpjError, setCnpjError]         = useState<string | null>(null)
  const cnpjDebounce                      = useRef<ReturnType<typeof setTimeout>>(undefined)

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [modalOpen, setModalOpen]   = useState(false)

  const [toast, setToast] = useState<{ msg: string; color?: string } | null>(null)
  const toastTimer        = useRef<ReturnType<typeof setTimeout>>(undefined)

  const showToast = useCallback((msg: string, color?: string) => {
    setToast({ msg, color })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }, [])

  // ─── Busca CNPJ via API quando não encontrado localmente ─────────────────
  useEffect(() => {
    const clean = search.replace(/\D/g, '')

    // Limpa resultado anterior se não é CNPJ
    if (!isCnpj(search)) {
      setCnpjResult(null)
      setCnpjError(null)
      setCnpjSearching(false)
      clearTimeout(cnpjDebounce.current)
      return
    }

    // Verifica se já existe localmente
    const existeLocalmente = importadores.some(
      i => i.cnpj.replace(/\D/g, '') === clean
    )
    if (existeLocalmente) {
      setCnpjResult(null)
      setCnpjError(null)
      return
    }

    // Debounce: aguarda 600ms depois de parar de digitar
    clearTimeout(cnpjDebounce.current)
    setCnpjSearching(true)
    setCnpjResult(null)
    setCnpjError(null)

    cnpjDebounce.current = setTimeout(async () => {
      try {
        // 1. Tenta ReceitaWS (estrutura mais rica)
        let data: ReceitaWSData | null = null

        try {
          const res = await fetch(
            `https://receitaws.com.br/v1/cnpj/${clean}`,
            { cache: 'no-store' }
          )
          if (res.ok) {
            const json = await res.json()
            if (json.status === 'OK') data = json
          }
        } catch {
          // CORS bloqueou ReceitaWS — tenta BrasilAPI
        }

        // 2. Fallback: BrasilAPI (normaliza para ReceitaWSData)
        if (!data) {
          const res2 = await fetch(
            `https://brasilapi.com.br/api/cnpj/v1/${clean}`,
            { cache: 'no-store' }
          )
          if (!res2.ok) {
            setCnpjError(
              res2.status === 404
                ? 'CNPJ não encontrado na Receita Federal.'
                : `Erro na consulta (HTTP ${res2.status}).`
            )
            setCnpjSearching(false)
            return
          }
          const b = await res2.json()
          // Normaliza BrasilAPI → ReceitaWSData
          data = {
            status:            'OK',
            nome:              b.razao_social ?? '',
            fantasia:          b.nome_fantasia ?? '',
            cnpj:              b.cnpj ?? '',
            tipo:              '',
            porte:             b.descricao_porte ?? b.porte ?? '',
            abertura:          b.data_inicio_atividade ?? '',
            situacao:          b.descricao_situacao_cadastral ?? '',
            data_situacao:     b.data_situacao_cadastral ?? '',
            natureza_juridica: b.natureza_juridica ?? '',
            logradouro:        b.logradouro ?? '',
            numero:            b.numero ?? '',
            complemento:       b.complemento ?? '',
            cep:               b.cep ?? '',
            bairro:            b.bairro ?? '',
            municipio:         b.municipio ?? '',
            uf:                b.uf ?? '',
            email:             b.email ?? '',
            // BrasilAPI retorna ddd+número junto, ex: "11999999999"
            telefone: [b.ddd_telefone_1, b.ddd_telefone_2]
              .filter(Boolean)
              .map((t: string) => {
                const d = t.replace(/\D/g, '')
                if (d.length === 11) return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
                if (d.length === 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`
                return t
              })
              .join(' / '),
            capital_social:    String(b.capital_social ?? ''),
            atividade_principal: b.cnae_fiscal_descricao
              ? [{ code: String(b.cnae_fiscal ?? ''), text: b.cnae_fiscal_descricao }]
              : [],
            atividades_secundarias: (b.cnaes_secundarios ?? []).map(
              (c: { codigo: number; descricao: string }) => ({ code: String(c.codigo), text: c.descricao })
            ),
            qsa: (b.qsa ?? []).map(
              (s: { nome_socio: string; qualificacao_socio: string }) => ({ nome: s.nome_socio, qual: s.qualificacao_socio })
            ),
          }
        }

        const imp = receitaWSToImportador(data, Date.now())
        setCnpjResult(imp)
        setCnpjError(null)
      } catch {
        setCnpjError('Não foi possível consultar a API. Verifique sua conexão.')
      } finally {
        setCnpjSearching(false)
      }
    }, 600)
  }, [search, importadores])

  // ─── Adiciona resultado da API à lista permanentemente ────────────────────
  function addCnpjResult() {
    if (!cnpjResult) return
    const novo = { ...cnpjResult, id: Date.now() }
    setImportadores(prev => [novo, ...prev])
    setCnpjResult(null)
    setSearch('')
    showToast(`✅ "${novo.empresa.split(' ').slice(0, 3).join(' ')}" adicionado à lista!`)
  }

  const filtered = useMemo(
    () => applyFilters(importadores, { search, chip, tab, sortCol, sortAsc }),
    [importadores, search, chip, tab, sortCol, sortAsc],
  )

  const stats = useMemo(() => calcStats(importadores), [importadores])

  function handleSort(col: SortColumn) {
    if (sortCol === col) setSortAsc(a => !a)
    else { setSortCol(col); setSortAsc(true) }
  }

  function selectRow(id: number) {
    setSelectedId(id)
  }

  const [form, setForm] = useState({
    empresa: '', cnpj: '', uf: '', tel: '', email: '', site: '',
    status: 'ativo' as Importador['status'],
    estoque: '', ncms: [] as string[], responsavel: 'Não informado', cidade: '',
  })

  function handleAddImportador() {
    if (!form.empresa || !form.cnpj || !form.uf) {
      showToast('⚠️ Preencha Empresa, CNPJ e UF!', '#fb8c00')
      return
    }
    const novo = createImportador(
      { ...form, cidade: form.uf, estoque: parseInt(form.estoque) || 0 },
      importadores.map(i => i.id),
    )
    setImportadores(prev => [novo, ...prev])
    setModalOpen(false)
    setForm({ empresa: '', cnpj: '', uf: '', tel: '', email: '', site: '', status: 'ativo', estoque: '', ncms: [], responsavel: 'Não informado', cidade: '' })
    showToast(`✅ "${form.empresa.split(' ').slice(0, 3).join(' ')}" cadastrado!`)
  }

  const selectedImp = importadores.find(i => i.id === selectedId) ?? null

  // ─── Determina se estamos em modo de busca CNPJ externo ──────────────────
  const cnpjMode = isCnpj(search)

  return (
    <div className={styles.root}>

      {/* ── SIDEBAR ───────────────────────────────────────────────── */}
      <nav className={styles.sidebar}>
        <div className={styles.logo}>
          <div className={styles.logoIcon}>📦</div>
          <div>
            <div className={styles.logoMark}>ImportTrack</div>
            <div className={styles.logoSub}>Radar NCM</div>
          </div>
        </div>
        <div className={styles.nav}>
          <div className={styles.navSection}>Principal</div>
          <div className={`${styles.navItem} ${styles.active}`}>
            <span className={styles.navIcon}>📊</span> <span>Dashboard</span>
          </div>
          <div className={styles.navItem}><span className={styles.navIcon}>🏭</span> <span>Importadores</span></div>
          <div className={styles.navItem}><span className={styles.navIcon}>📦</span> <span>NCMs</span></div>
          <div className={styles.navItem}><span className={styles.navIcon}>📈</span> <span>Estoque</span></div>
          <div className={styles.navSection}>Dados</div>
          <div className={styles.navItem}><span className={styles.navIcon}>🔌</span> <span>APIs Fonte</span></div>
          <div className={styles.navItem} onClick={() => setModalOpen(true)}>
            <span className={styles.navIcon}>➕</span> <span>Adicionar</span>
          </div>
        </div>
        <div className={styles.sidebarFooter}>
          <div className={styles.apiStatus}>
            <div className={styles.apiDot} />
            <span>APIs ativas</span>
          </div>
        </div>
      </nav>

      {/* ── MAIN ──────────────────────────────────────────────────── */}
      <div className={styles.main}>

        {/* TOPBAR */}
        <div className={styles.topbar}>
          <div style={{ flex: 1 }}>
            <span className={styles.topbarBread}>Páginas / Dashboard</span>
            <div className={styles.topbarTitle}>Dashboard de Importadores</div>
          </div>
          <div className={`${styles.searchWrap} ${cnpjMode ? styles.searchWrapCnpj : ''}`}>
            <span style={{ color: cnpjMode ? '#cb0c9f' : 'var(--text-light)', fontSize: 14 }}>
              {cnpjSearching ? '⏳' : cnpjMode ? '🏛️' : '🔍'}
            </span>
            <input
              className={styles.searchInput}
              type="text"
              placeholder="Buscar empresa, NCM ou digite um CNPJ..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button className={styles.searchClear} onClick={() => setSearch('')}>✕</button>
            )}
          </div>
          <button className={`${styles.btn} ${styles.btnGhost}`} onClick={() => exportToCsv(filtered)}>
            ⬇ Exportar
          </button>
          <button className={`${styles.btn} ${styles.btnAccent}`} onClick={() => setModalOpen(true)}>
            + Importador
          </button>
        </div>

        {/* ── CNPJ LOOKUP RESULT ─────────────────────────────────────── */}
        {cnpjMode && (
          <div className={styles.cnpjLookup}>
            {cnpjSearching && (
              <div className={styles.cnpjLookupSearching}>
                <span className={styles.cnpjSpinner} />
                Consultando CNPJ <strong>{search}</strong> na BrasilAPI...
              </div>
            )}

            {!cnpjSearching && cnpjError && (
              <div className={styles.cnpjLookupError}>
                <span>⚠️</span>
                <span>{cnpjError}</span>
              </div>
            )}

            {!cnpjSearching && cnpjResult && (
              <div className={styles.cnpjLookupResult}>
                <div className={styles.cnpjResultIcon}>🇧🇷</div>
                <div className={styles.cnpjResultInfo}>
                  <div className={styles.cnpjResultName}>{cnpjResult.empresa}</div>
                  <div className={styles.cnpjResultMeta}>
                    {cnpjResult.cnpj} · {cnpjResult.cidade}, {cnpjResult.uf} ·{' '}
                    <span className={cnpjResult.status === 'ativo' ? styles.cnpjStatusAtivo : styles.cnpjStatusInativo}>
                      {cnpjResult.status === 'ativo' ? '● Ativa' : '● Inativa'}
                    </span>
                  </div>
                  {cnpjResult.tel && (
                    <div className={styles.cnpjResultSocio}>📞 {cnpjResult.tel}</div>
                  )}
                  {cnpjResult.email && (
                    <div className={styles.cnpjResultSocio}>✉️ {cnpjResult.email}</div>
                  )}
                  {cnpjResult.responsavel !== 'Não informado' && (
                    <div className={styles.cnpjResultSocio}>👤 {cnpjResult.responsavel}</div>
                  )}
                </div>
                <div className={styles.cnpjResultActions}>
                  <button className={`${styles.btn} ${styles.btnAccent}`} style={{ fontSize: 12 }} onClick={addCnpjResult}>
                    + Adicionar à lista
                  </button>
                  <button
                    className={`${styles.btn} ${styles.btnGhost}`}
                    style={{ fontSize: 12 }}
                    onClick={() => window.open(`https://brasilapi.com.br/api/cnpj/v1/${search.replace(/\D/g,'')}`, '_blank')}
                  >
                    Ver JSON completo
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className={styles.content}>

          {/* ── STAT CARDS ─────────────────────────────────────────── */}
          <div className={styles.statsRow}>
            {[
              { icon: '🏭', label: 'Importadores Ativos', value: stats.ativos,                       delta: 'Total cadastrado' },
              { icon: '📦', label: 'NCMs Mapeados',       value: stats.ncmsMapeados,                 delta: 'Bolsas, mochilas, necessaires' },
              { icon: '📦', label: 'Itens em Estoque',    value: stats.totalEstoque.toLocaleString(), delta: 'Soma total' },
              { icon: '🔍', label: 'Resultado Filtrado',  value: filtered.length,                    delta: 'Empresas visíveis' },
            ].map((s, i) => (
              <div key={i} className={styles.statCard}>
                <div className={styles.statIcon}>{s.icon}</div>
                <div className={styles.statInfo}>
                  <div className={styles.statLabel}>{s.label}</div>
                  <div className={styles.statValue}>{s.value}</div>
                  <div className={styles.statDelta}>{s.delta}</div>
                </div>
              </div>
            ))}
          </div>

          {/* ── FILTER CHIPS ───────────────────────────────────────── */}
          <div className={styles.filtersBar}>
            <span className={styles.filterLabel}>Filtrar:</span>
            {FILTER_CHIPS.map(fc => (
              <button
                key={fc.value}
                className={`${styles.filterChip} ${chip === fc.value ? styles.active : ''}`}
                onClick={() => setChip(fc.value)}
              >
                {fc.label}
              </button>
            ))}
          </div>

          {/* ── TABLE + DETAIL ─────────────────────────────────────── */}
          <div className={styles.twoCol}>
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <div>
                  <div className={styles.cardTitle}>Importadores Cadastrados</div>
                  <div className={styles.cardSub}>Lista completa com filtros e ordenação</div>
                </div>
                <div className={styles.cardBadge}>
                  {filtered.length} empresa{filtered.length !== 1 ? 's' : ''}
                </div>
              </div>

              <div className={styles.tabBar}>
                {UF_TABS.map(t => (
                  <button
                    key={t.value}
                    className={`${styles.tabItem} ${tab === t.value ? styles.active : ''}`}
                    onClick={() => setTab(t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th onClick={() => handleSort('empresa')} style={{ cursor: 'pointer' }}>Empresa ↕</th>
                      <th onClick={() => handleSort('uf')} style={{ cursor: 'pointer' }}>UF ↕</th>
                      <th>NCMs</th>
                      <th onClick={() => handleSort('status')} style={{ cursor: 'pointer' }}>Status ↕</th>
                      <th>Contato</th>
                      <th>Estoque</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={6}>
                          <div className={styles.emptyState}>
                            <div className={styles.emptyIcon}>🔍</div>
                            <div className={styles.emptyText}>
                              {cnpjMode
                                ? 'CNPJ não encontrado na lista local'
                                : 'Nenhum importador encontrado'}
                            </div>
                            <div className={styles.emptySub}>
                              {cnpjMode
                                ? 'Aguarde — consultando a BrasilAPI acima...'
                                : 'Tente ajustar os filtros'}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : filtered.map((imp, i) => {
                      const grad      = AVATAR_GRADIENTS[i % AVATAR_GRADIENTS.length]
                      const stockPct  = Math.min(100, (imp.estoque / 1500) * 100)
                      const stockColor = imp.estoque > 500 ? '#43a047' : imp.estoque > 100 ? '#fb8c00' : '#e53935'
                      const statusLabel = imp.status === 'ativo' ? 'Ativo' : imp.status === 'inativo' ? 'Inativo' : 'Pendente'

                      return (
                        <tr
                          key={imp.id}
                          className={selectedId === imp.id ? styles.selected : ''}
                          onClick={() => selectRow(imp.id)}
                        >
                          <td>
                            <div className={styles.companyCell}>
                              <div className={styles.companyAvatar} style={{ background: grad }}>
                                {imp.empresa.charAt(0)}
                              </div>
                              <div>
                                <div className={styles.companyName}>{imp.empresa}</div>
                                <div className={styles.companyCnpj}>{imp.cnpj}</div>
                              </div>
                            </div>
                          </td>
                          <td><span className={styles.ufLabel}>{imp.uf}</span></td>
                          <td>
                            <div className={styles.ncmTags}>
                              {imp.ncms.slice(0, 2).map(n => (
                                <span key={n} className={styles.ncmTag}>{n}</span>
                              ))}
                              {imp.ncms.length > 2 && (
                                <span className={styles.ncmTag}>+{imp.ncms.length - 2}</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`${styles.statusBadge} ${styles[imp.status]}`}>
                              <span className={styles.statusDot} />
                              {statusLabel}
                            </span>
                          </td>
                          <td>
                            <a href={`mailto:${imp.email}`} className={styles.emailLink} onClick={e => e.stopPropagation()}>
                              {imp.email ? `✉ ${imp.email.split('@')[0]}@...` : '—'}
                            </a>
                          </td>
                          <td>
                            <div className={styles.stockCell}>
                              <div style={{ fontSize: 11, fontWeight: 600, color: stockColor }}>
                                {imp.estoque.toLocaleString()} un
                              </div>
                              <div className={styles.stockBar}>
                                <div className={styles.stockFill} style={{ width: `${stockPct}%`, background: stockColor }} />
                              </div>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* DETAIL PANEL */}
            <div className={styles.detailPanel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelCompanyName}>
                  {selectedImp ? selectedImp.empresa : 'Selecione um importador'}
                </div>
                <div className={styles.panelCnpj}>
                  {selectedImp
                    ? `${selectedImp.cnpj} · ${selectedImp.cidade}, ${selectedImp.uf}`
                    : 'Clique em uma linha da tabela para ver detalhes'}
                </div>
              </div>

              <div className={styles.panelBody}>
                {!selectedImp ? (
                  <div className={styles.emptyState}>
                    <div className={styles.emptyIcon}>🏭</div>
                    <div className={styles.emptyText}>Nenhum importador selecionado</div>
                    <div className={styles.emptySub}>Clique em uma linha para ver detalhes</div>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className={styles.panelSectionTitle}>Contatos</div>
                      {[
                        { icon: '👤', label: 'Responsável',         val: selectedImp.responsavel },
                        { icon: '📞', label: 'Telefone / WhatsApp', val: selectedImp.tel || '—' },
                        { icon: '✉️', label: 'E-mail',              val: selectedImp.email || '—' },
                      ].map(c => (
                        <div key={c.label} className={styles.contactItem}>
                          <span className={styles.contactIcon}>{c.icon}</span>
                          <div>
                            <span className={styles.contactLabel}>{c.label}</span>
                            <span className={styles.contactVal}>{c.val}</span>
                          </div>
                        </div>
                      ))}
                      {selectedImp.site && (
                        <div className={styles.contactItem}>
                          <span className={styles.contactIcon}>🌐</span>
                          <div>
                            <span className={styles.contactLabel}>Site</span>
                            <a href={selectedImp.site} target="_blank" rel="noreferrer" className={styles.siteLink}>
                              {selectedImp.site.replace('https://', '')}
                            </a>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Endereço — só exibe se veio da API */}
                    {selectedImp.logradouro && (
                      <div>
                        <div className={styles.panelSectionTitle}>Endereço</div>
                        <div className={styles.contactItem}>
                          <span className={styles.contactIcon}>📍</span>
                          <div>
                            <span className={styles.contactLabel}>Logradouro</span>
                            <span className={styles.contactVal}>
                              {selectedImp.logradouro}, {selectedImp.numero}
                              {selectedImp.complemento ? ` — ${selectedImp.complemento}` : ''}
                            </span>
                          </div>
                        </div>
                        <div className={styles.contactItem}>
                          <span className={styles.contactIcon}>🏘️</span>
                          <div>
                            <span className={styles.contactLabel}>Bairro / CEP</span>
                            <span className={styles.contactVal}>
                              {selectedImp.bairro} · {selectedImp.cep}
                            </span>
                          </div>
                        </div>
                        <div className={styles.contactItem}>
                          <span className={styles.contactIcon}>🏙️</span>
                          <div>
                            <span className={styles.contactLabel}>Município / UF</span>
                            <span className={styles.contactVal}>{selectedImp.cidade} — {selectedImp.uf}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Dados da Receita — só exibe se veio da API */}
                    {selectedImp.situacao && (
                      <div>
                        <div className={styles.panelSectionTitle}>Dados Receita Federal</div>
                        {[
                          { icon: '🏛️', label: 'Situação Cadastral', val: selectedImp.situacao },
                          { icon: '📅', label: 'Início de Atividade', val: selectedImp.abertura || '—' },
                          { icon: '🏢', label: 'Natureza Jurídica',   val: selectedImp.natureza_juridica || '—' },
                          { icon: '📊', label: 'Porte',               val: selectedImp.porte || '—' },
                          { icon: '💰', label: 'Capital Social',       val: selectedImp.capital_social || '—' },
                        ].map(c => (
                          <div key={c.label} className={styles.contactItem}>
                            <span className={styles.contactIcon}>{c.icon}</span>
                            <div>
                              <span className={styles.contactLabel}>{c.label}</span>
                              <span className={styles.contactVal}>{c.val}</span>
                            </div>
                          </div>
                        ))}
                        {selectedImp.cnae_principal && (
                          <div className={styles.contactItem}>
                            <span className={styles.contactIcon}>⚙️</span>
                            <div>
                              <span className={styles.contactLabel}>CNAE Principal</span>
                              <span className={styles.contactVal}>{selectedImp.cnae_principal}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Quadro de Sócios */}
                    {selectedImp.socios && selectedImp.socios.length > 0 && (
                      <div>
                        <div className={styles.panelSectionTitle}>Quadro Societário (QSA)</div>
                        {selectedImp.socios.map((socio, i) => (
                          <div key={i} className={styles.contactItem}>
                            <span className={styles.contactIcon}>👤</span>
                            <div>
                              <span className={styles.contactLabel}>Sócio {i + 1}</span>
                              <span className={styles.contactVal}>{socio}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div>
                      <div className={styles.panelSectionTitle}>Consulta Externa</div>
                      <div className={styles.externalApiBox}>
                        <div className={styles.externalApiInfo}>
                          <span className={styles.externalApiIcon}>🔗</span>
                          <div>
                            <div className={styles.externalApiTitle}>Dados Oficiais via API</div>
                            <div className={styles.externalApiDesc}>
                              Consulte situação cadastral, endereço e atividade diretamente nas fontes públicas.
                            </div>
                          </div>
                        </div>
                        <div className={styles.externalApiLinks}>
                          <a
                            href={`https://brasilapi.com.br/api/cnpj/v1/${selectedImp.cnpj.replace(/\D/g,'')}`}
                            target="_blank" rel="noreferrer"
                            className={styles.externalApiBtn}
                          >
                            🇧🇷 BrasilAPI
                          </a>
                          <a
                            href={`https://receitaws.com.br/v1/cnpj/${selectedImp.cnpj.replace(/\D/g,'')}`}
                            target="_blank" rel="noreferrer"
                            className={`${styles.externalApiBtn} ${styles.externalApiBtnSecondary}`}
                          >
                            🏛️ ReceitaWS
                          </a>
                          <a
                            href={`https://www.google.com/search?q=${encodeURIComponent(selectedImp.empresa)}`}
                            target="_blank" rel="noreferrer"
                            className={`${styles.externalApiBtn} ${styles.externalApiBtnSecondary}`}
                          >
                            🔍 Google
                          </a>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className={styles.panelSectionTitle}>NCMs Importados</div>
                      <div className={styles.ncmList}>
                        {selectedImp.ncms.length > 0 ? selectedImp.ncms.map(n => (
                          <div key={n} className={styles.ncmItem}>
                            <span className={styles.ncmCode}>{n}</span>
                            <span className={styles.ncmDesc}>{NCM_MAP[n] ?? n}</span>
                          </div>
                        )) : (
                          <div className={styles.apiNote}>Nenhum NCM mapeado para este importador.</div>
                        )}
                      </div>
                    </div>

                    <div className={styles.panelActions}>
                      <button
                        className={`${styles.btn} ${styles.btnGhost}`}
                        style={{ fontSize: 12, flex: 1 }}
                        onClick={() => {
                          if (selectedImp.ncms[0]) {
                            showToast('📦 Consultando NCM via BrasilAPI...')
                            setTimeout(() => openBrasilApiNcm(selectedImp.ncms[0]), 400)
                          }
                        }}
                        disabled={!selectedImp.ncms[0]}
                      >
                        📦 Ver NCM na BrasilAPI
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* ── API SOURCES ────────────────────────────────────────── */}
          <div className={styles.apiSources}>
            <div className={styles.apiSourcesTitle}>🔌 APIs de Código Aberto Integradas</div>
            <div className={styles.apiSourcesSub}>Fontes públicas utilizadas para enriquecimento dos dados</div>
            <div className={styles.apiGrid}>
              {[
                { icon: '🏛️', bg: 'rgba(203,12,159,0.1)',  name: 'ReceitaWS',         desc: 'Consulta CNPJ público e gratuito. Retorna razão social, situação cadastral, endereço e contatos.', endpoint: 'https://receitaws.com.br/v1/cnpj/{cnpj}' },
                { icon: '📦', bg: 'rgba(23,193,232,0.1)',  name: 'MDIC / Comex Stat', desc: 'Dados oficiais de comércio exterior. Consulta importações por NCM, empresa e país de origem.', endpoint: 'http://api.comexstat.mdic.gov.br/ncm' },
                { icon: '🗃️', bg: 'rgba(130,214,22,0.1)', name: 'NCM / Siscomex',     desc: 'Tabela de NCMs oficial. Consulta descrição, alíquotas de II, IPI, PIS/COFINS e atributos tarifários.', endpoint: 'https://brasilapi.com.br/api/ncm/v1/{codigo}' },
                { icon: '🇧🇷', bg: 'rgba(251,207,51,0.15)',name: 'Brasil API',         desc: 'API open-source com múltiplos endpoints: CNPJ, NCM, IBGE, CEP, cotações e dados fiscais.', endpoint: 'https://brasilapi.com.br/api/cnpj/v1/{cnpj}' },
                { icon: '📊', bg: 'rgba(73,163,241,0.1)', name: 'Open Importações',   desc: 'Dataset aberto do MDIC com exportações e importações mensais filtráveis por NCM e UF.', endpoint: 'http://www.mdic.gov.br/balanca/opendata' },
                { icon: '🔗', bg: 'rgba(171,94,234,0.1)', name: 'ViaCEP + IBGE',      desc: 'Localização e georreferenciamento dos importadores. Completa endereços automaticamente.', endpoint: 'https://viacep.com.br/ws/{cep}/json/' },
              ].map(api => (
                <div key={api.name} className={styles.apiCard}>
                  <div className={styles.apiCardHeader}>
                    <div className={styles.apiIcon} style={{ background: api.bg }}>{api.icon}</div>
                    <div className={styles.apiName}>{api.name}</div>
                  </div>
                  <div className={styles.apiDesc}>{api.desc}</div>
                  <div className={styles.apiEndpoint}>{api.endpoint}</div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>

      {/* ── MODAL ─────────────────────────────────────────────────── */}
      {modalOpen && (
        <div className={styles.modalOverlay} onClick={e => { if (e.target === e.currentTarget) setModalOpen(false) }}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <div className={styles.modalTitle}>➕ Novo Importador</div>
              <div className={styles.modalSub}>Cadastre um importador de acessórios e bolsas</div>
            </div>
            <div className={styles.modalBody}>
              <div className={styles.formGrid}>
                <div className={`${styles.formGroup} ${styles.full}`}>
                  <label>Razão Social</label>
                  <input className={styles.formInput} placeholder="DISTRIBUIDORA ABC IMPORTAÇÃO LTDA"
                    value={form.empresa} onChange={e => setForm(f => ({ ...f, empresa: e.target.value }))} />
                </div>
                <div className={styles.formGroup}>
                  <label>CNPJ</label>
                  <input className={styles.formInput} placeholder="00.000.000/0001-00"
                    value={form.cnpj} onChange={e => setForm(f => ({ ...f, cnpj: maskCnpj(e.target.value) }))} />
                </div>
                <div className={styles.formGroup}>
                  <label>UF</label>
                  <select className={styles.formSelect} value={form.uf} onChange={e => setForm(f => ({ ...f, uf: e.target.value }))}>
                    <option value="">Selecione</option>
                    {['SP','RJ','SC','RS','MG','PR','BA','CE','PE','GO','AM','PA'].map(uf => (
                      <option key={uf}>{uf}</option>
                    ))}
                  </select>
                </div>
                <div className={`${styles.formGroup} ${styles.full}`}>
                  <label>Telefone / WhatsApp</label>
                  <input className={styles.formInput} placeholder="(11) 99999-9999"
                    value={form.tel} onChange={e => setForm(f => ({ ...f, tel: e.target.value }))} />
                </div>
                <div className={`${styles.formGroup} ${styles.full}`}>
                  <label>E-mail Comercial</label>
                  <input className={styles.formInput} type="email" placeholder="contato@empresa.com.br"
                    value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
                </div>
                <div className={`${styles.formGroup} ${styles.full}`}>
                  <label>Site / Link Catálogo</label>
                  <input className={styles.formInput} placeholder="https://www.empresa.com.br"
                    value={form.site} onChange={e => setForm(f => ({ ...f, site: e.target.value }))} />
                </div>
                <div className={`${styles.formGroup} ${styles.full}`}>
                  <label>NCMs que importa (Ctrl+Click para múltiplos)</label>
                  <select className={styles.formSelect} multiple style={{ height: 120 }}
                    onChange={e => setForm(f => ({ ...f, ncms: Array.from(e.target.selectedOptions).map(o => o.value) }))}>
                    {Object.entries(NCM_MAP).map(([code, desc]) => (
                      <option key={code} value={code}>{code} — {desc}</option>
                    ))}
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label>Status</label>
                  <select className={styles.formSelect} value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as Importador['status'] }))}>
                    <option value="ativo">✅ Ativo</option>
                    <option value="pendente">⏳ Pendente</option>
                    <option value="inativo">⛔ Inativo</option>
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label>Estoque Estimado (un)</label>
                  <input className={styles.formInput} type="number" placeholder="500"
                    value={form.estoque} onChange={e => setForm(f => ({ ...f, estoque: e.target.value }))} />
                </div>
              </div>
              <div className={styles.modalActions}>
                <button className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setModalOpen(false)}>Cancelar</button>
                <button className={`${styles.btn} ${styles.btnAccent}`} onClick={handleAddImportador}>✓ Salvar Importador</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TOAST ─────────────────────────────────────────────────── */}
      <div className={`toast ${toast ? 'show' : ''}`} style={toast?.color ? { borderLeftColor: toast.color } : {}}>
        {toast?.msg}
      </div>
    </div>
  )
}

