# [ADR-0015]: Imagem do Site

## Dados

- **Status:** 🟢 Aceito
- **Data:** 2026-12-30
- **Proponentes:** [@Amaro-peter](https://github.com/Amaro-peter)

---

## Contexto e Problema

O site apresenta um certificado à API (ADR-0052 da API), lido de arquivos que são trocados com o servidor no ar. Isso pede um servidor Node comum, e a hospedagem ainda não foi escolhida.

A questão central é: **o que publicar para que o site rode igual em qualquer servidor?**

## Decisão

- **Uma imagem Docker** com o servidor `standalone` do Next.js: só o Node e os arquivos que o site usa.
- **Uma imagem por ambiente.** O Next.js grava os valores `NEXT_PUBLIC_*` dentro do JavaScript. O endereço do site e as impressões digitais da chave da API são informados ao construir, e sem eles o build para.
- **Todo o resto vem do ambiente** ao iniciar. Nenhum segredo entra na imagem.
- O processo não é root e funciona com o disco só de leitura, exceto `.next/cache`.
- **O CI constrói e testa a imagem em todo PR**, mas não publica.

O modo `standalone` só é ligado no build da imagem (`NEXT_OUTPUT=standalone`), porque o `next start`, usado nos testes, não o serve.

## Alternativas Consideradas

**1. Uma imagem só, com os valores trocados ao iniciar**

Exigiria alterar o JavaScript já gerado, cujas impressões digitais as regras de script conferem ([ADR-0011](./0011-regras-de-script-e-paginas-geradas-a-cada-visita.md)).

**2. Uma plataforma como a Vercel**

Cuida do servidor por nós, mas os certificados em arquivos precisariam de outro caminho. Continua possível: a imagem não impede.

## Consequências (Trade-offs)

### Positivas / Benefícios

- O que o CI testa é o que roda no servidor.

### Negativas / Riscos

- Trocar a chave de cifra da API exige construir o site de novo com as duas impressões digitais, antes da troca.
- O cache das páginas é de cada servidor. Com vários, uma mudança pode levar até cinco minutos para aparecer em todos.

## Referências

- [Next.js: output](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
- [Next.js: Self-Hosting](https://nextjs.org/docs/app/guides/self-hosting)
