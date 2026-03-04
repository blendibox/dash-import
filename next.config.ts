import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'export',      // gera pasta /out com HTML estático
  trailingSlash: true,   // compatível com maioria dos servidores estáticos
  images: {
    unoptimized: true,   // obrigatório no static export
  },
}

export default nextConfig
