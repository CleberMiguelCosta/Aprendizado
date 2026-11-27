# Aprendizado

Ambiente pessoal de estudos: notas, categorias, arquivos, áudio e repetição espaçada com FSRS. Cada pessoa vê apenas os próprios dados.

## Requisitos

- Node.js 20 ou superior
- Na primeira execução a API baixa e sobe um PostgreSQL local. Não é preciso instalar Docker nem o Postgres do sistema.
- Se preferir um banco externo, use o `docker-compose.yml` ou um PostgreSQL já existente e defina `EMBEDDED_POSTGRES=false`.

## Instalação

```bash
npm install
copy .env.example .env
npm run dev
```

No PowerShell, `copy .env.example .env`. A interface fica em http://localhost:5173 e a API em http://127.0.0.1:4000.

Crie a conta na tela de registro. Para fechar novos cadastros depois disso, use `ALLOW_REGISTRATION=false`.

## Scripts

- `npm run dev` sobe a API e a interface.
- `npm test` executa os testes do fuso horário, da busca e do FSRS.
- `npm run backup` grava um instantâneo em `backups/`. O arquivo contém hashes de senha; guarde-o em local privado. Se `pg_dump` existir, também gera `database.sql`. No armazenamento local, a pasta de uploads é copiada junto.
- `npm run restore -w @aprendizado/api -- backups/<data>/data.json --confirm` substitui os dados do banco. Os binários precisam estar de volta na pasta `uploads`.

## O que funciona sem serviço externo

- Conta, sessão em cookie httpOnly e isolamento por usuário.
- Categorias e subcategorias, cor, ícone, favorito, arquivo e ordenação. Um conteúdo pode estar em várias categorias. Arquivar não apaga notas, arquivos nem cartões.
- Notas com formatação, tarefas, código, links, imagens, comentários, tags e salvamento automático. Se a mesma nota mudar em outro lugar, o salvamento avisa e pede recarregar ou substituir. As últimas 20 versões ficam guardadas.
- Upload de TXT, Markdown, PDF, DOCX, MP3, WAV, M4A e OGG, com limite de tamanho e checagem do conteúdo. PDF, texto e DOCX têm visualização; áudio tem player com velocidade, avanço, marcadores e retomada do ponto.
- Cartões com pergunta, resposta, categorias e tags. A revisão usa o FSRS: Novamente, Difícil, Bom e Fácil. A fila prioriza aprendizado vencido, depois revisões do dia, depois cartões novos, respeitando os limites diários. A última avaliação pode ser desfeita por 15 minutos.
- Busca global, fixados, painel e estatísticas calculados a partir do uso real.
- Tempo de estudo contado enquanto a aplicação está visível.

## O que depende de configuração

Sem `OPENAI_API_KEY`, a geração de cartões e a transcrição não inventam resultado. A tela explica a variável que falta. Com a chave, e opcionalmente `OPENAI_BASE_URL`, `OPENAI_MODEL` e `OPENAI_TRANSCRIBE_MODEL`, a IA sugere cartões e resumos para edição antes de salvar, e a transcrição de áudio mostra o estado “em andamento”.

Sem as variáveis `S3_*`, os arquivos ficam em `uploads/`. Com bucket, chave e segredo, o mesmo fluxo grava em um serviço compatível com S3.

## Atalhos da revisão

Espaço ou Enter revela a resposta. Depois de revelada, espaço marca Bom. As teclas 1, 2, 3 e 4 escolhem Novamente, Difícil, Bom e Fácil.

## Produção

```bash
npm run build
$env:NODE_ENV="production"
npm start
```

A API passa a servir a interface compilada. Em produção o cookie de sessão usa `Secure`, então o site precisa de HTTPS.

### Frontend na Vercel

O repositório já inclui `vercel.json` para publicar só o frontend. Defina `VITE_API_URL` na Vercel apontando para a API em outro host, e na API configure `CLIENT_ORIGIN`, `COOKIE_SAMESITE=none` e `TRUST_PROXY=true`. Passo a passo em [docs/deploy-vercel.md](docs/deploy-vercel.md).
