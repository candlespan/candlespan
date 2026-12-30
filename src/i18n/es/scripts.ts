import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Spanish. A page puts it over the texts of the chart. */
export const es: Language = Object.freeze({
  locale: 'es',
  texts: Object.freeze({
    'My scripts': 'Mis scripts',
    'not in this browser, perhaps on another device': 'no está en este navegador, quizá en otro dispositivo',
    Examples: 'Ejemplos',
    Restore: 'Restaurar',
    'Back to the script': 'Volver al script',
    'There is no earlier version yet': 'Aún no hay ninguna versión anterior',
    'larger than {size}': 'mayor que {size}',
    'The editor could not be loaded': 'No se pudo cargar el editor',
    'Script editor': 'Editor de scripts',
    'Add to chart': 'Añadir al gráfico',
    'Press Add to chart to see it': 'Pulse «Añadir al gráfico» para verlo',
    'Version {version}': 'Versión {version}',
    'not saved': 'sin guardar',
    Checking: 'Comprobando',
    'Saved. The chart shows this version': 'Guardado. El gráfico muestra esta versión',
    'Your text is saved. The chart still shows version {version}':
      'Su texto está guardado. El gráfico sigue mostrando la versión {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Su texto está guardado. Aún no está en el gráfico por este motivo',
    'The chart has no prices yet to try it with': 'El gráfico aún no tiene precios con los que probarlo',
    '{script} was saved somewhere else': '{script} se guardó en otro lugar',
    'This script was deleted somewhere else': 'Este script se eliminó en otro lugar',
    'Open that one': 'Abrir esa versión',
    'The other version is open': 'Está abierta la otra versión',
    'Your own copy. The script of {author} stays as it is': 'Es su propia copia. El script de {author} no cambia',
    'Keep mine as a copy': 'Conservar el mío como copia',
    'Tab indents. Escape, then Tab leaves the text': 'Tab aplica sangría. Escape y después Tab sale del texto',
    'There are no scripts in this file': 'No hay scripts en este archivo',
    'more than {count} scripts': 'más de {count} scripts',
    Import: 'Importar',
    'Stop the import': 'Detener la importación',
    'Import ({count})': 'Importar ({count})',
    Export: 'Exportar',
    'Export all': 'Exportar todos',
    'already there': 'ya existe',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'El script de otra persona se ejecuta en un entorno aislado (sandbox). Ve los precios del gráfico y los ajustes que usted le da, y nada de su cuenta',
    'Not deleted, because they were changed since: {count}': 'No eliminados, porque se modificaron después: {count}',
    'and {count} more': 'y {count} más',
    'Not imported: {problem}': 'No importado: {problem}',
    'Imported: {count}': 'Importados: {count}',
    'Imported: {count} of {all}': 'Importados: {count} de {all}',
    'Imported: {count}, with an error: {failed}': 'Importados: {count}, con error: {failed}',
    'This script': 'Este script',
    'Change its name in the text': 'Cambie el nombre en el texto',
    'This name does not work': 'Este nombre no se puede usar',
    'Not deleted. {problem}': 'No se eliminó. {problem}',
    '{script} deleted': '{script} eliminado',
    'This text is only on this page until you save it': 'Este texto está solo en esta página hasta que lo guarde',
    Functions: 'Funciones',
    'What a bar has': 'Datos de una vela',
    'Copy for an AI': 'Copiar para una IA',
    'Copied. Paste it into your AI and write what you want': 'Copiado. Péguelo en su IA y escriba lo que quiere',
    'Nothing can be copied here, so it is a file now': 'Aquí no se puede copiar, así que se guardó como archivo',
    'Your scripts are only in this browser': 'Sus scripts están solo en este navegador',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'El navegador puede eliminarlos: al borrar sus datos y, en Safari, también si usted no hace clic ni escribe aquí durante 7 días. Exporte lo que quiera conservar',
    'Your scripts could not be loaded. Nothing was deleted': 'No se pudieron cargar sus scripts. No se eliminó nada',
    'only in this browser yet': 'por ahora solo en este navegador',
    'Only in this browser yet: {count}': 'Por ahora solo en este navegador: {count}',
    'Go back to version {version}': 'Volver a la versión {version}',
    'On this chart {input} stays at {value}': 'En este gráfico, {input} se mantiene en {value}',
    'Exported: {count}': 'Exportados: {count}',
    '{name}() needs a number, for example bar.close': '{name}() necesita un número, por ejemplo bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'línea {line}: {name}() necesita un número, por ejemplo bar.close',
    '{name}() needs a whole number from 1 on as its length':
      '{name}() necesita como período un número entero a partir de 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'línea {line}: {name}() necesita como período un número entero a partir de 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() necesita dos números enteros a partir de 1, por ejemplo {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'línea {line}: {name}() necesita dos números enteros a partir de 1, por ejemplo {name}(10, 5)',
    '{name}() takes no length': '{name}() no admite período',
    'line {line}: {name}() takes no length': 'línea {line}: {name}() no admite período',
    '{name}() needs the whole bar, not one price': '{name}() necesita la vela completa, no un solo precio',
    'line {line}: {name}() needs the whole bar, not one price':
      'línea {line}: {name}() necesita la vela completa, no un solo precio',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() necesita dos números, por ejemplo bar.close y una media',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'línea {line}: {name}() necesita dos números, por ejemplo bar.close y una media',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() necesita primero true o false, por ejemplo bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'línea {line}: {name}() necesita primero true o false, por ejemplo bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() necesita history: 'all' en el script",
    "line {line}: {name}() needs history: 'all' in the script":
      "línea {line}: {name}() necesita history: 'all' en el script",
    '{name}() has to be called exactly once for every bar': '{name}() debe llamarse exactamente una vez por cada vela',
    'line {line}: {name}() has to be called exactly once for every bar':
      'línea {line}: {name}() debe llamarse exactamente una vez por cada vela',
    '{name}() has to be made in "start"': '{name}() debe crearse en "start"',
    'line {line}: {name}() has to be made in "start"': 'línea {line}: {name}() debe crearse en "start"',
    '"start" has to return a function': '"start" debe devolver una función',
    'line {line}: "start" has to return a function': 'línea {line}: "start" debe devolver una función',
    'export default script({ … }) is missing': 'falta export default script({ … })',
    'line {line}: export default script({ … }) is missing': 'línea {line}: falta export default script({ … })',
    'a script cannot import anything else': 'un script no puede importar nada más',
    'line {line}: a script cannot import anything else': 'línea {line}: un script no puede importar nada más',
    'gives other values each time': 'da valores distintos cada vez',
    'line {line}: gives other values each time': 'línea {line}: da valores distintos cada vez',
    'From {author}': 'De {author}',
    'it cannot be read': 'no se puede leer',
    'has an error': 'tiene un error',
    'needs a newer version of this page': 'requiere una versión más reciente de esta página',
    'has a hidden sign, so something else could run than what is shown':
      'tiene un carácter oculto, así que podría ejecutarse algo distinto de lo que se muestra',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'línea {line}: tiene un carácter oculto, así que podría ejecutarse algo distinto de lo que se muestra',
    'a comment begins here, write a space after "<"': 'aquí empieza un comentario, escriba un espacio después de "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'línea {line}: aquí empieza un comentario, escriba un espacio después de "<"',
    'becomes a program of more than {size}': 'genera un programa de más de {size}',
    'line {line}: becomes a program of more than {size}': 'línea {line}: genera un programa de más de {size}',
    'its settings are not those of its text, save it again':
      'los ajustes del script no son los de su texto, guárdelo de nuevo',
    'line {line}: {problem}': 'línea {line}: {problem}',
    'stopped, too slow': 'detenido, demasiado lento',
    'cannot be read, look for a name that is declared twice or a bracket':
      'no se puede leer, busque un nombre declarado dos veces o un paréntesis o una llave fuera de lugar',
    'stopped by your broker': 'detenido por su bróker',
    '{script} was running when the page closed. Start it again?':
      '{script} estaba en ejecución cuando se cerró la página. ¿Iniciarlo de nuevo?',
    'scripts are not available': 'los scripts no están disponibles',
    script: 'script',
    'script by {author}': 'script de {author}',
    'no longer in your scripts': 'ya no está en sus scripts',
  } satisfies Record<ScriptText, string>),
});
