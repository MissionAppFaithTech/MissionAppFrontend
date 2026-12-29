# [ADR-0011]: Regras de Script e Páginas Geradas a cada Visita

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-29
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

O site mostra textos escritos por pessoas e dados de doação nas mesmas páginas. Quem oferta confia que a chave Pix na tela é a do missionário.

O navegador aceita uma lista do que cada página pode executar e carregar (Content Security Policy). A lista mais segura dá um código de uso único a cada visita, e só roda o script que o traz. Uma página pronta de antemão não pode trazer um código novo, e o [ADR-0005](./0005-renderizacao-server-first-com-cache-components.md) deixa uma parte de cada página pronta.

A questão central é: **como garantir que só os nossos scripts rodem em todas as páginas, e o que muda na forma de gerá-las?**

## Decisão

### 1. Duas formas de gerar uma página

| Grupo        | Páginas                                         | Como é gerada              | O que aprova os scripts                          |
| ------------ | ----------------------------------------------- | -------------------------- | ------------------------------------------------ |
| `(live)`     | Todas as outras                                 | A cada visita, no servidor | Código aleatório de 128 bits, novo a cada visita |
| `(prepared)` | Início e guia da igreja (`/missionary-council`) | Uma vez, no `pnpm build`   | Impressão digital (SHA-256) de cada script       |

- Cada grupo tem o seu layout raiz. Ir de um grupo ao outro carrega a página inteira.
- Os dados compartilhados continuam em `'use cache'`: gerar a página a cada visita não aumenta as chamadas à API.
- O proxy cria o código e descarta qualquer código ou regra que venha no pedido.
- Só entram em `(prepared)` páginas cujo texto é escrito por nós. `scripts/prepared-pages.mjs` interrompe o build se outra página ficar pronta de antemão.

### 2. As regras

`src/lib/security/contentPolicy.ts` é o único lugar das regras, e elas valem para todas as páginas, sem exceção.

- **Scripts:** só os nossos. Nunca `'unsafe-inline'` nem `'unsafe-eval'`; o segundo existe só em desenvolvimento, porque o React precisa dele.
- **Estilos:** o MUI entrega os seus juntos, com o código da visita. Os poucos atributos `style` que o Next.js e o MUI escrevem são aprovados pelo texto exato. Os nossos ficam em `sx` ou `className`.
- **Vídeos:** só o endereço de privacidade do YouTube e o player do Vimeo.
- **Imagens e envios:** o próprio site e os endereços de `MEDIA_ORIGINS`.
- **Nada de terceiros:** fontes, bandeiras e scripts saem do nosso servidor.
- **Trusted Types:** o navegador recusa texto onde ele poderia virar código. As únicas exceções são o endereço dos arquivos do nosso build e texto sem nenhuma marcação (`src/lib/security/trustedScripts.ts`).
- O lint recusa HTML a partir de texto. Cada exceção é nomeada na linha, com o motivo.

### 3. Relatórios

O navegador avisa `POST /api/security/reports` quando bloqueia algo. O log guarda o grupo da página, a regra, o tipo do que foi bloqueado, a família do navegador, a versão do site e a hora. Endereços completos, trechos de código e dados da pessoa são descartados. Um relatório nunca muda nada: qualquer um pode enviar um, e extensões causam muitos.

### 4. Entrada em vigor

As regras começam em modo de aviso (`Content-Security-Policy-Report-Only`) e passam a bloquear em um PR seguinte, quando nenhuma página gerar avisos em nenhum dos navegadores testados.

## Justificativa

- **Uma regra única** é mais fácil de conferir do que uma lista de exceções por página.
- **O código por visita** é a recomendação do Next.js para páginas geradas no servidor, e a impressão digital, a da especificação para páginas fixas.
- **Duas páginas prontas** preservam a velocidade das portas de entrada do site sem abrir mão da regra.

## Alternativas Consideradas

**1. Permitir scripts embutidos (`'unsafe-inline'`)**

Descartada: mantém todas as páginas prontas, mas não distingue o nosso script de outro.

**2. Aprovar por impressão digital também as páginas com texto de pessoas**

Descartada: a impressão digital aprova o que estiver no HTML, inclusive o que alguém tiver escrito.

**3. Endereços separados para o site público e a área privada**

Descartada: os perfis públicos ficariam ao lado da área privada de qualquer forma, e a pessoa perceberia a troca de endereço.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Um texto salvo por alguém aparece como texto, e um script que chegue à página não roda.
- O início e o guia da igreja saem inteiros do build, o que antes não acontecia com nenhuma página.
- Nenhum outro servidor recebe pedidos de quem abre o site, exceto os vídeos.

### Negativas / Riscos

- As páginas de `(live)` não podem ser guardadas por uma CDN, e o servidor trabalha mais por visita: em medição local, de 9% a 15% menos visitas por segundo. O início passou a atender 2,5 vezes mais.
- O início e o guia da igreja não sabem quem os abriu. O logotipo pergunta ao servidor (`/api/auth/home`), que leva cada pessoa à sua página inicial.
- Ir de uma página comum para uma dessas duas abre um documento novo. O aviso que estava na tela passa para a página seguinte, e o resto do estado em memória recomeça.
- Os botões aparecem antes de o React chegar a eles. Um clique feito nesse intervalo é repetido uma vez (`src/lib/earlyPress.ts`).
- Uma atualização do Next.js ou do MUI pode trazer um estilo novo. `e2e/content-policy.spec.ts` abre todas as páginas e falha se algo for bloqueado.

## Relação com outros ADRs

Substitui, no [ADR-0005](./0005-renderizacao-server-first-com-cache-components.md), a parte pronta de antemão (App Shell) das páginas de `(live)`. O restante continua valendo: leitura no servidor, `'use cache'` e `<Suspense>` em volta de cada leitura de sessão.

## Referências

- [Next.js: Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)
- [MDN: Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- [MDN: Trusted Types API](https://developer.mozilla.org/en-US/docs/Web/API/Trusted_Types_API)
- [MUI: integração com o App Router](https://mui.com/material-ui/integrations/nextjs/)
