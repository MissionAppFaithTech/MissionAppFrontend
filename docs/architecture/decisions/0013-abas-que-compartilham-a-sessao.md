# [ADR-0013]: Abas que Compartilham a Sessão

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-30
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

As abas de um navegador usam os mesmos cookies, mas cada página guarda dados próprios na memória. O [ADR-0010](./0010-sessao-cifrada-no-bff-e-renovacao-por-uma-aba.md) impede que uma aba aja em nome de outra conta, e deixa três situações mal resolvidas:

- duas entradas da mesma pessoa ao mesmo tempo terminam na tela de conflito;
- a tela de conflito limpa tudo, mesmo que a pessoa já tenha entrado de novo em outra aba;
- quem sai em uma aba deixa os dados à vista nas outras, e no botão Voltar.

A questão central é: **como as abas concordam sobre a sessão, sem que uma delas decida pelas outras?**

## Decisão

### 1. Várias sessões da mesma pessoa

- Fica a entrada mais recente (`loginAt`) e, no empate, o maior contexto. A ordem em que os cookies chegam não importa.
- A escolha só vale depois que a API confirma essa sessão, em `POST /api/auth/reconcile`, assinado pela chave dela. As outras saem do navegador nessa mesma resposta.
- Se a API não confirma, ou se este navegador não tem a chave da mais recente, nenhuma outra toma o lugar: é um conflito.

Esta parte substitui "nunca escolhe entre duas sessões" do ADR-0010. Entre pessoas diferentes, continua assim.

### 2. Tela de conflito

- Fica em `/auth/session-conflict`, sem dados de nenhuma conta e com um botão.
- O botão leva um comprovante de dois minutos, cifrado pelo servidor, com o resumo dos cookies que a tela viu. Se eles mudaram, nada é apagado e a página confere de novo.
- Os comprovantes têm chaves próprias (`SESSION_ACTION_KEYS_JSON`), nunca iguais às dos cookies.

### 3. Entrar

- Só uma aba entra por vez, sob uma trava do navegador (`ma:enter`). A segunda mostra "Finalizando login em outra aba…", usa a sessão que acabou de ser aberta, depois de a API a confirmar, e **não envia a senha**.
- Um cadastro nunca é aproveitado: ele pede outra conta.

### 4. Sair

- O site espera a API por 1,5 segundo. Sem confirmação, este navegador sai assim mesmo e a pessoa é avisada.
- Sem conexão com o site, "Sair da conta" fica desativado e diz por quê: só o servidor apaga estes cookies. Quando a conexão volta, nada é enviado sozinho.

### 5. O que as outras abas mostram

- Quem entra, sai ou limpa avisa as outras abas (`BroadcastChannel`). O aviso não diz o que mudou nem autoriza nada: cada aba pergunta ao servidor.
- A mesma conferência acontece quando a pessoa volta à aba e quando o navegador devolve uma página guardada. Essa página volta escondida até a resposta.
- Sem sessão, a aba vai para a entrada. Com outra sessão, descarta o que mostrava e pede para reabrir a página: nunca muda de conta sozinha.

## Justificativa

- **O servidor decide**, porque só ele abre os cookies. As abas apenas perguntam na hora certa.
- **Avisos sem conteúdo** não dão nada a quem conseguir forjar um.

## Alternativas Consideradas

**1. Enviar a sessão pelo aviso entre as abas**

Descartada: um aviso perdido ou forjado mudaria a conta de uma página.

**2. Conferir a sessão a cada poucos segundos**

Descartada: custaria pedidos em todas as abas abertas, e a troca acontece em momentos conhecidos.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Duas abas entrando juntas terminam com uma sessão só, sem perguntas.
- Sair em uma aba tira os dados das outras.

### Negativas / Riscos

- Quem escrevia em uma aba perde o texto quando outra conta entra no mesmo navegador.
- O servidor do site exige duas variáveis novas.
- Navegadores sem Web Locks não esperam a outra aba: as duas entram, e vale a mais recente.

## Referências

- [MDN: Web Locks API](https://developer.mozilla.org/docs/Web/API/Web_Locks_API)
- [MDN: BroadcastChannel](https://developer.mozilla.org/docs/Web/API/BroadcastChannel)
- [web.dev: Back/forward cache](https://web.dev/articles/bfcache)
