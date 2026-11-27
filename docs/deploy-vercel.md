# Deploy do frontend na Vercel

O frontend (`apps/web`) vai para a Vercel. A API (`apps/api`) precisa de outro host com Node e PostgreSQL (Railway, Render, Fly.io, VPS etc.).

## 1. API em produção

No host da API, use um PostgreSQL externo e variáveis assim:

```env
NODE_ENV=production
PORT=4000
EMBEDDED_POSTGRES=false
DATABASE_URL=postgresql://usuario:senha@host:5432/aprendizado
CLIENT_ORIGIN=https://seu-projeto.vercel.app
CLIENT_ORIGINS=https://seu-projeto.vercel.app
COOKIE_SAMESITE=none
TRUST_PROXY=true
ALLOW_REGISTRATION=true
```

Depois de criar a conta, feche o registro com `ALLOW_REGISTRATION=false`.

Para arquivos, configure S3 ou um disco persistente em `UPLOAD_DIR`.

## 2. Frontend na Vercel

1. Envie o repositório para o GitHub.
2. Em [vercel.com](https://vercel.com) → **Add New Project** → importe o repo.
3. Em **Settings → Build and Deployment**:
   - **Root Directory**: deixe vazio (raiz do repositório).
   - **Framework Preset**: Other (ou deixe o `vercel.json` mandar).
   - **Output Directory**: `public` (o build copia `apps/web/dist` para `public`).
4. Em **Environment Variables**, defina:

| Nome | Valor |
|---|---|
| `VITE_API_URL` | `https://sua-api.exemplo.com` (sem `/` no final) |

5. Faça o deploy (Redeploy do último commit se a implantação antiga ainda estiver falhando).

Se a URL da Vercel mudar (domínio customizado), atualize `CLIENT_ORIGIN` / `CLIENT_ORIGINS` na API.

## 3. Conferência rápida

- Abra o site na Vercel e registre/entre.
- Se o login falhar por cookie, confira `COOKIE_SAMESITE=none`, HTTPS na API e `CLIENT_ORIGIN` idêntico ao endereço do site.
- Upload grande: a API precisa aceitar o tamanho em `MAX_UPLOAD_MB` / `MAX_AUDIO_MB`.

## Observação

A Vercel só hospeda a interface. Banco, sessões, uploads e FSRS ficam na API.
