// Fica no lugar da biblioteca `re2js` (ver vite.config.ts). O Firestore só a usa nas buscas por texto das "pipelines", que
// o app não tem, e ela pesava mais que todas as telas juntas. Se um dia alguém usar uma pipeline com texto, este erro
// explica por que não funciona: basta tirar a troca do vite.config.ts.
export const RE2JS = {
  compile(): never {
    throw new Error('Busca por texto em pipelines está desligada neste app: ver src/dados/sem-re2js.ts');
  },
};
