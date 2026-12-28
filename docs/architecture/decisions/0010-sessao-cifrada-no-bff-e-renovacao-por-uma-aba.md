# [ADR-0010]: Sessão Cifrada no BFF e Renovação por uma Única Aba

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-28
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

A API passa a aceitar cada segredo de renovação **uma única vez** ([ADR-0049 do backend](https://github.com/MissionAppFaithTech/MissionAppBackend/blob/main/docs/architecture/decisions/0049-sessoes-de-uso-unico-com-escritor-isolado.md)): um segundo uso encerra todas as sessões da conta.

Hoje o site renova em dois lugares, no proxy e no BFF, e guarda em memória as renovações recentes para que pedidos simultâneos não repitam o segredo. Essa memória é de cada processo. Com duas instâncias do site, ou duas abas, o segredo pode ser enviado duas vezes.

A questão central é: **como o site guarda a sessão e garante que cada segredo de renovação seja enviado uma só vez, por uma só aba?**

## Decisão

### 1. Cookies da sessão

| Cookie                          | Conteúdo                                | Quem grava             |
| ------------------------------- | --------------------------------------- | ---------------------- |
| `__Host-ma-proof-<contexto>`    | Prova do navegador: 32 bytes aleatórios | Só o login ou cadastro |
| `__Host-ma-tokens-<contexto>-0` | Pacote cifrado das gerações pares       | Login ou renovação     |
| `__Host-ma-tokens-<contexto>-1` | Pacote cifrado das gerações ímpares     | Renovação              |

- Todos são `HttpOnly`, `Secure`, `SameSite=Lax` e `Path=/`. Em desenvolvimento, sem HTTPS, os nomes não têm `__Host-`, e produção nunca lê esses nomes.
- O pacote é um JWE (`dir`, `A256GCM`) com o par de tokens e os prazos. O par nunca se separa, e o JavaScript da página nunca o vê.
- Cada renovação grava o outro lado e apaga o usado **na mesma resposta**. Uma leitura, uma página, um prefetch ou um erro nunca grava nem apaga um cookie de sessão.
- A API recebe só o SHA-256 da prova.
- As chaves ficam em `SESSION_COOKIE_KEYS_JSON`. Todas abrem e só a ativa cifra, então trocar de chave não derruba ninguém. Uma chave ausente é um problema do servidor: responde 503 e mantém os cookies.

### 2. Leitura

O BFF lê o cabeçalho `Cookie` inteiro, com as repetições, e chega a um destes resultados:

| Resultado    | Quando                                                        | O que faz                             |
| ------------ | ------------------------------------------------------------- | ------------------------------------- |
| Sem sessão   | Nada, ou só restos de sessões encerradas                      | Segue como visitante                  |
| Uma sessão   | Prova e pacote íntegros, dentro do prazo                      | Usa a geração mais nova               |
| Conflito     | Duas sessões, nome repetido, pacote alterado ou contraditório | Bloqueia as ações privadas            |
| Indisponível | Falta a chave do cookie                                       | Pede para esperar e mantém os cookies |

Nunca escolhe entre duas sessões nem recorre ao pacote antigo quando o novo falha.

### 3. Uma renovação por vez

- Só `POST /api/auth/refresh` renova, e só `renewSession()` o chama. O proxy e o servidor não renovam mais.
- As abas disputam uma trava do navegador (Web Locks, `ma:auth`). Quem a obtém relê o estado dos cookies e só envia se outra aba ainda não renovou.
- Antes de enviar, a aba anota a geração. Se a resposta se perde e o pacote novo não chegou, essa geração nunca é reenviada, em nenhuma aba: é preciso entrar de novo.
- Uma recusa que prova que o segredo não foi usado (503 `E_AUTH_UNAVAILABLE`, 429) pode ser tentada de novo depois da espera indicada.
- Sem Web Locks não há renovação automática: o acesso vale até vencer.

### 4. Cada página pertence a uma sessão

- A página guarda o contexto da sessão com que o servidor a gerou e o envia em cada pedido privado (`x-missionapp-context` ou o primeiro argumento da action). Se outra conta entrou, a resposta é 409 `E_CONTEXT_CHANGED` e nada muda.
- Antes de um pedido, `ensureSession()` renova um acesso que está para vencer. Depois o pedido sai **uma vez** e nunca é repetido.
- `PrivateArea` guarda as áreas privadas no servidor. Com o acesso vencido, mostra uma tela neutra enquanto o navegador renova; com um conflito, só o botão que limpa a sessão local.
- Toda rota que altera algo exige a origem exata do site.
- Um erro nunca apaga cookies. Quem encerra uma sessão no navegador é a saída ou `POST /api/auth/clear-local`, pelo contexto.

## Justificativa

- **A trava é do navegador**, onde está a disputa. Uma memória no servidor não enxerga outra instância.
- **Dois lados alternados** impedem que uma resposta atrasada apague o pacote mais novo.
- **Web Locks** existe em todos os navegadores atuais e libera a trava sozinho se a aba fechar.

## Alternativas Consideradas

**1. Manter a renovação no proxy**

Descartada: o proxy não sabe das outras abas, e uma navegação cancelada perderia o par novo.

**2. Guardar a sessão no servidor do site**

Descartada: exigiria um banco próprio do site para algo que a API já guarda.

**3. Coordenar as abas só com `BroadcastChannel`**

Descartada: avisa, mas não garante que uma aba espere pela outra.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Cinco abas abertas depois de uma pausa fazem uma renovação só.
- Os tokens ficam cifrados também no disco do navegador.

### Negativas / Riscos

- Quem volta depois de 90 minutos vê uma tela breve enquanto o navegador renova.
- Uma resposta perdida numa rede ruim pede um novo login.
- Os cookies ficam maiores: até 3 KB por pacote, com um teste que recusa acima disso.

Este ADR substitui o [ADR-0007](./0007-identificacao-do-aparelho-e-gestao-de-sessoes.md) e a parte de renovação no proxy do [ADR-0006](./0006-mutacoes-em-server-actions-e-renovacao-de-sessao-no-proxy.md).

## Referências

- [Web Locks API](https://developer.mozilla.org/docs/Web/API/Web_Locks_API): exclusão entre abas da mesma origem
- [RFC 7516](https://www.rfc-editor.org/rfc/rfc7516): formato JWE
- [Prefixos de cookie](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Set-Cookie#cookie_prefixes): garantias de `__Host-`
