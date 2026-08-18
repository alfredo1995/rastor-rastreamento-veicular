# RASTOR — Site Institucional

Landing page institucional do RASTOR (uma das soluções da TrackMax Hub).
Single-page HTML+CSS standalone, sem framework, sem build.

## Como hospedar

### Em hospedagem compartilhada (cPanel, Locaweb, HostGator, Hostinger, etc)

1. Acesse o **File Manager** do seu painel
2. Vá até a pasta `public_html/` (ou pasta raiz do domínio)
3. Faça upload do conteúdo deste pacote
4. **Atenção**: extraia também o arquivo `.htaccess` (alguns gerenciadores escondem arquivos que começam com ponto — habilite "mostrar arquivos ocultos")
5. Pronto: acesse o domínio configurado

### Estrutura final esperada no servidor

```
public_html/
├── index.html       (página principal)
├── .htaccess        (config Apache: HTTPS, cache, segurança)
├── robots.txt       (SEO)
├── sitemap.xml      (SEO)
└── README.md        (este arquivo, pode remover do servidor)
```

### Em VPS / nginx

Coloque o conteúdo em `/var/www/html/` (ou onde o nginx serve).
O `.htaccess` é específico de Apache; se for nginx, use as regras
equivalentes:

```nginx
# Compressao
gzip on;
gzip_types text/html text/css application/javascript image/svg+xml;

# Cache
location ~* \.(css|js|png|jpg|jpeg|svg|webp|ico)$ {
    expires 30d;
    add_header Cache-Control "public, immutable";
}

# Headers de seguranca
add_header X-Content-Type-Options "nosniff";
add_header X-Frame-Options "SAMEORIGIN";
add_header Referrer-Policy "strict-origin-when-cross-origin";

# Pagina 404 vai pro index (SPA-like)
error_page 404 /index.html;
```

### Em CDN estática (Netlify, Vercel, Cloudflare Pages, GitHub Pages)

1. Faça upload do diretório inteiro
2. A configuração do `.htaccess` é ignorada — o serviço aplica HTTPS
   e gzip por padrão
3. Configure o domínio personalizado no painel da CDN

## Editar conteúdo

Tudo está em **`index.html`** (HTML + CSS no `<style>` interno).

Pra alterar:
- **Texto principal**: procure os títulos de seção e edite
- **Cores**: variáveis CSS no topo do `<style>` (`--blue`, `--indigo`, etc)
- **Contato**: links `mailto:suporte@trackmax.com.br`
- **Footer**: rodapé da seção `<footer>`

## Domínio sugerido

`rastor.com.br` ou `rastor.trackmax.com.br`

Atualize o `sitemap.xml` e `robots.txt` com a URL final.

## Suporte

Em caso de dúvidas, contato: **suporte@trackmax.com.br**

---

TMAX TELECOM · CNPJ 60.505.378/0001-79 · São Paulo — SP
Mais uma das Soluções da TrackMax Hub.
