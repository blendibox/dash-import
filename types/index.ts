// ============================================================
// Tipos base do domínio
// ============================================================

export type Status = 'ativo' | 'inativo' | 'pendente'

export interface Importador {
  id: number
  empresa: string
  cnpj: string
  uf: string
  cidade: string
  status: Status
  tel: string
  email: string
  site: string
  ncms: string[]
  estoque: number
  responsavel: string

  // Campos extras preenchidos quando o importador vem da BrasilAPI
  // (opcionais — não existem nos registros do JSON local)
  fantasia?:         string
  logradouro?:       string
  numero?:           string
  complemento?:      string
  bairro?:           string
  cep?:              string
  natureza_juridica?: string
  porte?:            string
  capital_social?:   string
  abertura?:         string
  situacao?:         string
  cnae_principal?:   string
  socios?:           string[]   // lista de nomes dos sócios
  inscricao_estadual?: string   // BrasilAPI não retorna IE diretamente, mas guardamos se disponível
}

// ============================================================
// Resposta da BrasilAPI CNPJ
// https://brasilapi.com.br/api/cnpj/v1/{cnpj}
// ============================================================
export interface BrasilApiCnpjResponse {
  cnpj:                             string
  razao_social:                     string
  nome_fantasia:                    string
  data_inicio_atividade:            string
  descricao_situacao_cadastral:     string
  codigo_situacao_cadastral:        number
  data_situacao_cadastral:          string
  nome_cidade_exterior:             string | null
  codigo_natureza_juridica:         number
  natureza_juridica:                string
  logradouro:                       string
  numero:                           string
  complemento:                      string
  cep:                              string
  bairro:                           string
  municipio:                        string
  uf:                               string
  ddd_telefone_1:                   string
  ddd_telefone_2:                   string
  ddd_fax:                          string
  email:                            string
  descricao_porte:                  string
  porte:                            string
  opcao_pelo_simples:               boolean
  data_opcao_pelo_simples:          string | null
  data_exclusao_do_simples:         string | null
  opcao_pelo_mei:                   boolean
  situacao_especial:                string | null
  data_situacao_especial:           string | null
  capital_social:                   number
  cnae_fiscal:                      number
  cnae_fiscal_descricao:            string
  cnaes_secundarios: Array<{
    codigo: number
    descricao: string
  }>
  qsa: Array<{
    identificador_de_socio:         number
    nome_socio:                     string
    cpf_cnpj_socio:                 string
    codigo_qualificacao_socio:      number
    qualificacao_socio:             string
    data_entrada_sociedade:         string
    codigo_pais:                    number | null
    Australia:                      string | null
    codigo_qualificacao_representante_legal: number | null
    qualificacao_representante_legal: string | null
    nome_representante_legal:       string | null
    cpf_representante_legal:        string | null
  }>
}

// ============================================================
// Resposta da BrasilAPI NCM
// https://brasilapi.com.br/api/ncm/v1/{codigo}
// ============================================================
export interface BrasilApiNcmResponse {
  codigo:      string
  descricao:   string
  data_inicio: string
  data_fim:    string
  tipo_ato:    string
  numero_ato:  string
  ano_ato:     string
}
