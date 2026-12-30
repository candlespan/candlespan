import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Brazilian Portuguese. A page puts it over the texts of the chart. */
export const ptBR: Language = Object.freeze({
  locale: 'pt-BR',
  texts: Object.freeze({
    'My scripts': 'Meus scripts',
    'not in this browser, perhaps on another device': 'não está neste navegador, talvez em outro dispositivo',
    Examples: 'Exemplos',
    Restore: 'Restaurar',
    'Back to the script': 'Voltar ao script',
    'There is no earlier version yet': 'Ainda não há nenhuma versão anterior',
    'larger than {size}': 'maior que {size}',
    'The editor could not be loaded': 'Não foi possível carregar o editor',
    'Script editor': 'Editor de scripts',
    'Add to chart': 'Adicionar ao gráfico',
    'Press Add to chart to see it': 'Pressione “Adicionar ao gráfico” para vê-lo',
    'Version {version}': 'Versão {version}',
    'not saved': 'não salvo',
    Checking: 'Verificando',
    'Saved. The chart shows this version': 'Salvo. O gráfico mostra esta versão',
    'Your text is saved. The chart still shows version {version}':
      'Seu texto está salvo. O gráfico ainda mostra a versão {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Seu texto está salvo. Ele ainda não está no gráfico por este motivo',
    'The chart has no prices yet to try it with': 'O gráfico ainda não tem preços para testá-lo',
    '{script} was saved somewhere else': '{script} foi salvo em outro lugar',
    'This script was deleted somewhere else': 'Este script foi excluído em outro lugar',
    'Open that one': 'Abrir essa versão',
    'The other version is open': 'A outra versão está aberta',
    'Your own copy. The script of {author} stays as it is': 'Esta é a sua própria cópia. O script de {author} não muda',
    'Keep mine as a copy': 'Manter o meu como cópia',
    'Tab indents. Escape, then Tab leaves the text': 'Tab aplica recuo. Escape e depois Tab sai do texto',
    'There are no scripts in this file': 'Não há scripts neste arquivo',
    'more than {count} scripts': 'mais de {count} scripts',
    Import: 'Importar',
    'Stop the import': 'Parar a importação',
    'Import ({count})': 'Importar ({count})',
    Export: 'Exportar',
    'Export all': 'Exportar todos',
    'already there': 'já existe',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'O script de outra pessoa é executado em um ambiente isolado (sandbox). Ele vê os preços do gráfico e as configurações que você fornece, e nada da sua conta',
    'Not deleted, because they were changed since: {count}': 'Não excluídos, porque foram alterados depois: {count}',
    'and {count} more': 'e mais {count}',
    'Not imported: {problem}': 'Não importado: {problem}',
    'Imported: {count}': 'Importados: {count}',
    'Imported: {count} of {all}': 'Importados: {count} de {all}',
    'Imported: {count}, with an error: {failed}': 'Importados: {count}, com erro: {failed}',
    'This script': 'Este script',
    'Change its name in the text': 'Altere o nome no texto',
    'This name does not work': 'Este nome não pode ser usado',
    'Not deleted. {problem}': 'Não foi excluído. {problem}',
    '{script} deleted': '{script} excluído',
    'This text is only on this page until you save it': 'Este texto está somente nesta página até você salvá-lo',
    Functions: 'Funções',
    'What a bar has': 'Dados de um candle',
    'Copy for an AI': 'Copiar para uma IA',
    'Copied. Paste it into your AI and write what you want': 'Copiado. Cole na sua IA e escreva o que você quer',
    'Nothing can be copied here, so it is a file now': 'Não é possível copiar aqui, então foi salvo como arquivo',
    'Your scripts are only in this browser': 'Seus scripts estão somente neste navegador',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'O navegador pode excluí-los: quando os dados dele são limpos e, no Safari, também quando você passa 7 dias sem clicar nem digitar aqui. Exporte o que quiser manter',
    'Your scripts could not be loaded. Nothing was deleted':
      'Não foi possível carregar seus scripts. Nada foi excluído',
    'only in this browser yet': 'por enquanto somente neste navegador',
    'Only in this browser yet: {count}': 'Por enquanto somente neste navegador: {count}',
    'Go back to version {version}': 'Voltar à versão {version}',
    'On this chart {input} stays at {value}': 'Neste gráfico, {input} permanece em {value}',
    'Exported: {count}': 'Exportados: {count}',
    '{name}() needs a number, for example bar.close': '{name}() precisa de um número, por exemplo bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'linha {line}: {name}() precisa de um número, por exemplo bar.close',
    '{name}() needs a whole number from 1 on as its length':
      '{name}() precisa, como período, de um número inteiro a partir de 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'linha {line}: {name}() precisa, como período, de um número inteiro a partir de 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() precisa de dois números inteiros a partir de 1, por exemplo {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'linha {line}: {name}() precisa de dois números inteiros a partir de 1, por exemplo {name}(10, 5)',
    '{name}() takes no length': '{name}() não aceita período',
    'line {line}: {name}() takes no length': 'linha {line}: {name}() não aceita período',
    '{name}() needs the whole bar, not one price': '{name}() precisa do candle inteiro, não de um único preço',
    'line {line}: {name}() needs the whole bar, not one price':
      'linha {line}: {name}() precisa do candle inteiro, não de um único preço',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() precisa de dois números, por exemplo bar.close e uma média',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'linha {line}: {name}() precisa de dois números, por exemplo bar.close e uma média',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() precisa primeiro de true ou false, por exemplo bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'linha {line}: {name}() precisa primeiro de true ou false, por exemplo bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() precisa de history: 'all' no script",
    "line {line}: {name}() needs history: 'all' in the script":
      "linha {line}: {name}() precisa de history: 'all' no script",
    '{name}() has to be called exactly once for every bar':
      '{name}() deve ser chamada exatamente uma vez para cada candle',
    'line {line}: {name}() has to be called exactly once for every bar':
      'linha {line}: {name}() deve ser chamada exatamente uma vez para cada candle',
    '{name}() has to be made in "start"': '{name}() deve ser criada em "start"',
    'line {line}: {name}() has to be made in "start"': 'linha {line}: {name}() deve ser criada em "start"',
    '"start" has to return a function': '"start" deve retornar uma função',
    'line {line}: "start" has to return a function': 'linha {line}: "start" deve retornar uma função',
    'export default script({ … }) is missing': 'falta export default script({ … })',
    'line {line}: export default script({ … }) is missing': 'linha {line}: falta export default script({ … })',
    'a script cannot import anything else': 'um script não pode importar mais nada',
    'line {line}: a script cannot import anything else': 'linha {line}: um script não pode importar mais nada',
    'gives other values each time': 'dá valores diferentes a cada vez',
    'line {line}: gives other values each time': 'linha {line}: dá valores diferentes a cada vez',
    'From {author}': 'De {author}',
    'it cannot be read': 'não é possível ler',
    'has an error': 'tem um erro',
    'needs a newer version of this page': 'requer uma versão mais recente desta página',
    'has a hidden sign, so something else could run than what is shown':
      'tem um caractere oculto, então pode ser executado algo diferente do que é mostrado',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'linha {line}: tem um caractere oculto, então pode ser executado algo diferente do que é mostrado',
    'a comment begins here, write a space after "<"': 'um comentário começa aqui, digite um espaço depois de "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'linha {line}: um comentário começa aqui, digite um espaço depois de "<"',
    'becomes a program of more than {size}': 'gera um programa de mais de {size}',
    'line {line}: becomes a program of more than {size}': 'linha {line}: gera um programa de mais de {size}',
    'its settings are not those of its text, save it again':
      'as configurações do script não são as do texto dele, salve-o novamente',
    'line {line}: {problem}': 'linha {line}: {problem}',
    'stopped, too slow': 'parado, lento demais',
    'cannot be read, look for a name that is declared twice or a bracket':
      'não é possível ler, procure um nome declarado duas vezes ou um parêntese ou uma chave fora do lugar',
    'stopped by your broker': 'parado pela sua corretora',
    '{script} was running when the page closed. Start it again?':
      '{script} estava em execução quando a página foi fechada. Iniciar novamente?',
    'scripts are not available': 'os scripts não estão disponíveis',
    script: 'script',
    'script by {author}': 'script de {author}',
    'no longer in your scripts': 'não está mais nos seus scripts',
  } satisfies Record<ScriptText, string>),
});
