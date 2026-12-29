# [ADR-0012]: Chave do Navegador e Pedidos Assinados

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-29
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

O [ADR-0010](./0010-sessao-cifrada-no-bff-e-renovacao-por-uma-aba.md) guarda a sessão em cookies cifrados e nunca reenvia uma renovação sem resposta. Duas consequências pesam:

- Numa rede ruim, a resposta que se perde pede um novo login a quem não fez nada errado.
- Os cookies bastam para agir em nome da pessoa, em qualquer navegador para onde sejam levados.

A API passa a entregar de novo uma renovação perdida, mas só ao navegador que a pediu ([ADR-0050 do backend](https://github.com/MissionAppFaithTech/MissionAppBackend/blob/main/docs/architecture/decisions/0050-chave-do-navegador-e-recuperacao-da-renovacao.md)). A questão central é: **como o site prova de qual navegador veio cada pedido, e como recupera uma renovação sem resposta?**

## Decisão

### 1. Uma chave por entrada

- Antes de entrar, o navegador cria um par ECDSA P-256 com a Web Crypto e o guarda no IndexedDB. A parte privada assina e não pode ser exportada, nem pelo nosso código.
- A chave pública vai no corpo assinado, e a sua impressão digital (RFC 7638) vai **dentro** do envelope cifrado da senha.
- O pacote da sessão no cookie passa à versão 8 e leva a chave pública. Um pacote anterior conta como sessão encerrada: cada pessoa entra mais uma vez.
- As abas usam a mesma chave. Cada entrada cria outra, e a saída apaga a sua.
- Sem a chave, só uma nova entrada funciona. Cookies sozinhos nunca cadastram outra.
- Um navegador que não consegue guardar a chave é avisado antes de digitar a senha.

### 2. O que é assinado

| Assinado                                                                   | Sem assinatura                              |
| -------------------------------------------------------------------------- | ------------------------------------------- |
| Entrar, cadastrar apoiador, renovar, conferir, retomar, sair               | Leituras, curtidas, seguir e denúncias      |
| Encerrar todas as sessões                                                  | Recuperação de senha                        |
| Nas próximas entregas: mudanças sensíveis da conta e todo conteúdo público | Cadastros feitos antes de existir uma conta |

Uma Server Action não consegue levar a assinatura. O que é assinado vira uma rota em `src/app/api/`, com `withSignedEntry` (entrada) ou `withSignedSession` (sessão aberta). O restante continua em Server Actions ([ADR-0006](./0006-mutacoes-em-server-actions-e-renovacao-de-sessao-no-proxy.md)).

### 3. Um único formato

`src/lib/signature/profile.ts` descreve o formato, a [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421) com a biblioteca `http-message-signatures`. O que fugir dele é recusado antes de a API ser chamada:

- cobre método, endereço completo, sessão, tipo e digest do corpo ([RFC 9530](https://www.rfc-editor.org/rfc/rfc9530)), nesta ordem;
- vale no máximo 30 segundos, com 5 de diferença entre relógios. O navegador acerta a hora pelas respostas do site;
- leva um número de uso único, anotado por 60 segundos no Dragonfly principal da API (`REPLAY_STORE_URL`), com um usuário que só escreve `ma:replay:*`. Repetido, responde 409. Sem resposta do Dragonfly, 503: a dúvida nunca vira permissão.

Só depois disso o site informa à API qual chave assinou. O tipo `VerifiedBrowserRequest` só sai de `verifyRequest()`, e é o único que `backendFetch` aceita para isso.

### 4. Renovação sem resposta

Esta parte substitui a regra "nunca é reenviada" do ADR-0010.

1. Antes de enviar, a aba anota `{contextId, generation, start, pending, retryUsed}`. A anotação não é segredo e não autoriza nada.
2. Sem uma resposta certa, relê os cookies. Se o pacote novo chegou, segue.
3. Se não chegou, pergunta o que houve (`/api/auth/refresh/check`), o que não muda nada.
4. Se ainda dá para recuperar, repete **uma** vez (`/api/auth/refresh/resume`), com outra assinatura. A API devolve os mesmos tokens.
5. Depois disso, mostra "Aguardando conexão" e "Tentar novamente". Recarregar a página não dá outra tentativa automática, e a volta da conexão só pergunta.

`/api/auth/refresh`, que trata um segredo antigo como roubo, recebe cada geração no máximo uma vez. Se os cookies voltarem a uma geração que o navegador já deixou, ele também pergunta antes.

### 5. Trocar de conta no mesmo navegador

A entrada nova leva, já assinada pela chave antiga, a saída da sessão que ela substitui. Sem essa assinatura, a sessão antiga sai do navegador, mas não é encerrada na API: quem entra com cookies alheios não derruba o dono.

## Justificativa

- **A assinatura é automática** e leva menos de 1 ms. A pessoa não vê nada novo.
- **Perguntar antes de repetir** separa a rede ruim do roubo sem abrir uma janela de tolerância.
- **A conferência fica no servidor do site**, que já guarda a sessão. A API recebe só o resultado, por um canal que ela autentica.

## Alternativas Consideradas

**1. DPoP ([RFC 9449](https://www.rfc-editor.org/rfc/rfc9449))**

Descartada: assina o método e o endereço, mas não o corpo.

**2. Aceitar o segredo antigo por alguns segundos**

Descartada: atenderia também quem tivesse copiado os cookies.

**3. Passkeys em cada pedido**

Descartada: pediria um gesto da pessoa a cada renovação.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Cookies copiados não renovam, não encerram e não alteram nada em outro navegador.
- Uma resposta perdida se resolve sozinha na maioria das vezes, com os mesmos prazos.

### Negativas / Riscos

- Cada pessoa entra mais uma vez quando isto for publicado.
- O site passa a depender do Dragonfly principal para entrar, renovar e sair. Sem ele, quem está dentro continua lendo até o acesso vencer.
- Navegadores que apagam os dados de um site sem visitas apagam também a chave, e a pessoa entra de novo.
- A assinatura não protege de um script que rode na própria página; isso é papel do [ADR-0011](./0011-regras-de-script-e-paginas-geradas-a-cada-visita.md).
- A biblioteca de assinatura soma cerca de 16 KB, baixados só por quem vai assinar.

## Referências

- [RFC 9421: HTTP Message Signatures](https://www.rfc-editor.org/rfc/rfc9421)
- [RFC 9530: Digest Fields](https://www.rfc-editor.org/rfc/rfc9530)
- [RFC 7638: JWK Thumbprint](https://www.rfc-editor.org/rfc/rfc7638)
- [MDN: SubtleCrypto](https://developer.mozilla.org/docs/Web/API/SubtleCrypto)
