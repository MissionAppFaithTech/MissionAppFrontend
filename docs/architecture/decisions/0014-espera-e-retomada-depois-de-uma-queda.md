# [ADR-0014]: Espera e Retomada Depois de uma Queda

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-30
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

O [ADR-0012](./0012-chave-do-navegador-e-pedidos-assinados.md) guarda no Dragonfly principal da API os números de uso único dos pedidos assinados. Quando ele reinicia, esquece os que já viu. O ADR-0051 da API define o que continua funcionando em cada queda e por quanto tempo esperar.

No site faltavam três respostas: como não aceitar de novo um pedido já usado, como as páginas que esperam descobrem que o serviço voltou, e como evitar que todas voltem no mesmo segundo.

A questão central é: **como retomar sozinho o que é seguro, sem repetir nada que a pessoa enviou?**

## Decisão

### 1. Um Dragonfly novo não autoriza nada

- A cada conexão, o servidor do site pergunta há quanto tempo o Dragonfly está no ar. Antes de **65 segundos**, todo pedido assinado recebe 503 com `Retry-After`.
- Se só a rede caiu, o tempo no ar é longo e a volta é imediata.
- O usuário do site no Dragonfly precisa da permissão `+INFO`, além de `+SET`. Sem ela, tudo o que é assinado é recusado e o motivo vai para o log.

### 2. Situação pública

`GET /api/status` responde se o que é assinado e a entrada funcionam. Não recebe cookies nem diz o motivo. Cada servidor confere os serviços no máximo uma vez a cada 2 segundos, por mais gente que pergunte.

### 3. Páginas que esperam

- Mostram "Estamos restabelecendo o acesso. Você pode continuar vendo campanhas e ofertas." e nunca o formulário de entrada.
- Perguntam a situação com esperas sorteadas, entre zero e um limite que dobra de 2 até 60 segundos, sem descer abaixo do `Retry-After`. Só uma aba visível pergunta e avisa as outras.
- Quando os serviços voltam, cada página espera ainda até 30 segundos sorteados.
- "Tentar novamente" não espera nada disso: só o `Retry-After`, ou 5 segundos.

### 4. O que se repete sozinho

Só a leitura da página e a renovação da sessão, que começa perguntando o que aconteceu com a tentativa anterior. Uma volta automática acontece no máximo uma vez por minuto. Postagens, formulários, curtidas e entradas nunca são reenviados: o texto fica, e a pessoa aperta o botão.

## Justificativa

- **Esperas sorteadas** espalham os pedidos. Iguais, elas derrubariam de novo um serviço que acabou de voltar.
- **O tempo no ar** vem do próprio Dragonfly, então cada servidor chega sozinho à mesma conclusão.

## Alternativas Consideradas

**1. Guardar os números usados também na memória de cada servidor**

Descartada: um servidor não sabe o que outro já aceitou.

**2. Reenviar os formulários quando o serviço voltar**

Descartada: ninguém sabe se o primeiro envio chegou a valer, e a pessoa pode ter mudado de ideia.

## Consequências (Trade-offs)

### Positivas / Benefícios

- Uma queda curta termina sem senha e sem apertar nada.
- Quem espera quase não pesa nos serviços.

### Negativas / Riscos

- Depois de uma queda longa, uma página pode levar até um minuto e meio para voltar sozinha.
- Um ambiente recém-criado recusa entradas nos primeiros 65 segundos.

## Referências

- [Google SRE: Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- [AWS: Exponential Backoff and Jitter](https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/)
