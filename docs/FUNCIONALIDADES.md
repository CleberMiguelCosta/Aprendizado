# Funcionalidades

## Conta

O cadastro e o login usam e-mail e senha. A senha é armazenada com bcrypt. A sessão fica em cookie `httpOnly` e cada consulta filtra os dados pelo usuário autenticado. Alterações de senha, conta e exportação ficam em Configurações.

## Painel

Mostra conteúdos cadastrados, revisões pendentes, cartões já graduados, sequência de dias, tempo de estudo e a curva de retenção dos últimos dias. "Continuar aprendendo" lista o que foi aberto por último.

## Categorias

Uma categoria tem nome, descrição, ícone, cor, categoria pai, fixação e arquivamento. Arquivar não apaga notas, arquivos nem cartões. O mesmo conteúdo pode estar em várias categorias. Dentro de uma categoria, a ordem manual sobe ou desce os itens.

## Notas

O editor aceita títulos, listas, tarefas, código com destaque, links, imagens, destaque de trechos e comentários. O salvamento é automático e envia a versão atual. Se a nota mudou em outro lugar, a gravação é recusada para não sobrescrever o texto. Um trecho selecionado vira cartão só depois da confirmação.

## Arquivos

Os formatos aceitos são conferidos pela extensão e pela assinatura do conteúdo. O texto de TXT, Markdown, DOCX e PDF entra na busca. PDF abre no navegador, DOCX vira HTML e o original baixa pelo botão correspondente. Áudio segue para o player.

## Cartões e FSRS

Cada cartão guarda pergunta, resposta, categorias, etiquetas e, se houver, imagem, áudio ou origem. O áudio pode ser enviado na edição do cartão ou escolhido na biblioteca; na revisão ele aparece junto com a pergunta, com controles de ouvir, pausar, repetir e velocidade. A resposta fica oculta até o pedido. As notas Novamente, Difícil, Bom e Fácil alimentam o FSRS, que grava o próximo vencimento. Cartões novos respeitam o limite diário. Cartões em aprendizado vencidos continuam na frente da fila. É possível suspender ou recomeçar um cartão.

## Áudio

O player controla velocidade, avanço e retrocesso. A posição é gravada ao pausar. Marcadores guardam um instante e uma anotação. A transcrição só começa com `OPENAI_API_KEY`; enquanto processa, a tela mostra o estado e, se falhar, a mensagem do serviço.

## Inteligência artificial

"Sugerir cartões" e o resumo pedem um serviço compatível com a API da OpenAI. As sugestões aparecem para edição e só entram na coleção quando você confirma. Sem chave, a interface mostra o que falta no `.env`.

## Busca, fixados e relatórios

A busca percorre títulos e texto indexado de notas, arquivos, transcrições, cartões, categorias e etiquetas, com filtro por tipo. Fixar uma categoria, nota, arquivo, cartão, trecho ou marcador de áudio reúne tudo em Conteúdos fixados. Os relatórios contam revisões, acertos, tempo, categorias mais ativas, cartões difíceis e o calendário do período escolhido.
