import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Italian. A page puts it over the texts of the chart. */
export const it: Language = Object.freeze({
  locale: 'it',
  texts: Object.freeze({
    'My scripts': 'I miei script',
    'not in this browser, perhaps on another device': 'non in questo browser, forse su un altro dispositivo',
    Examples: 'Esempi',
    Restore: 'Ripristina',
    'Back to the script': 'Torna allo script',
    'There is no earlier version yet': "Non c'è ancora una versione precedente",
    'larger than {size}': 'supera {size}',
    'The editor could not be loaded': "Impossibile caricare l'editor",
    'Script editor': 'Editor di script',
    'Add to chart': 'Aggiungi al grafico',
    'Press Add to chart to see it': 'Premi «Aggiungi al grafico» per vederlo',
    'Version {version}': 'Versione {version}',
    'not saved': 'non salvato',
    Checking: 'Verifica',
    'Saved. The chart shows this version': 'Salvato. Il grafico mostra questa versione',
    'Your text is saved. The chart still shows version {version}':
      'Il tuo testo è salvato. Il grafico mostra ancora la versione {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Il tuo testo è salvato. Non è ancora sul grafico, per questo motivo',
    'The chart has no prices yet to try it with': 'Il grafico non ha ancora prezzi con cui provarlo',
    '{script} was saved somewhere else': '{script} è stato salvato altrove',
    'This script was deleted somewhere else': 'Questo script è stato eliminato altrove',
    'Open that one': "Apri l'altro",
    'The other version is open': "È aperta l'altra versione",
    'Your own copy. The script of {author} stays as it is': "La tua copia. L'originale resta com'è, autore: {author}",
    'Keep mine as a copy': 'Conserva il mio come copia',
    'Tab indents. Escape, then Tab leaves the text': 'Tab fa rientrare il testo. Esc e poi Tab esce dal testo',
    'There are no scripts in this file': 'In questo file non ci sono script',
    'more than {count} scripts': 'script: più di {count}',
    Import: 'Importa',
    'Stop the import': "Interrompi l'importazione",
    'Import ({count})': 'Importa ({count})',
    Export: 'Esporta',
    'Export all': 'Esporta tutto',
    'already there': 'già presente',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      "Lo script di un'altra persona viene eseguito in una sandbox. Vede i prezzi del grafico e le impostazioni che gli dai, e nulla del tuo account",
    'Not deleted, because they were changed since: {count}': 'Non eliminati, perché modificati nel frattempo: {count}',
    'and {count} more': 'altri: {count}',
    'Not imported: {problem}': 'Non importato: {problem}',
    'Imported: {count}': 'Importati: {count}',
    'Imported: {count} of {all}': 'Importati: {count} di {all}',
    'Imported: {count}, with an error: {failed}': 'Importati: {count}, con un errore: {failed}',
    'This script': 'Questo script',
    'Change its name in the text': 'Cambia il nome nel testo',
    'This name does not work': 'Questo nome non si può usare',
    'Not deleted. {problem}': 'Non eliminato. {problem}',
    '{script} deleted': 'Eliminato: {script}',
    'This text is only on this page until you save it': 'Questo testo è solo in questa pagina finché non lo salvi',
    Functions: 'Funzioni',
    'What a bar has': 'Contenuto di una candela',
    'Copy for an AI': "Copia per un'IA",
    'Copied. Paste it into your AI and write what you want': 'Copiato. Incollalo nella tua IA e scrivi che cosa vuoi',
    'Nothing can be copied here, so it is a file now': 'Qui non si può copiare, quindi ora è un file',
    'Your scripts are only in this browser': 'I tuoi script sono solo in questo browser',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'Il browser può eliminarli: quando si cancellano i suoi dati, e Safari anche quando qui non fai clic né scrivi per 7 giorni. Esporta ciò che vuoi conservare',
    'Your scripts could not be loaded. Nothing was deleted':
      'Impossibile caricare i tuoi script. Non è stato eliminato nulla',
    'only in this browser yet': 'per ora solo in questo browser',
    'Only in this browser yet: {count}': 'Per ora solo in questo browser: {count}',
    'Go back to version {version}': 'Torna alla versione {version}',
    'On this chart {input} stays at {value}': 'Su questo grafico {input} resta: {value}',
    'Exported: {count}': 'Esportati: {count}',
    '{name}() needs a number, for example bar.close': '{name}() richiede un numero, per esempio bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'riga {line}: {name}() richiede un numero, per esempio bar.close',
    '{name}() needs a whole number from 1 on as its length':
      'il periodo di {name}() deve essere un numero intero da 1 in su',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'riga {line}: il periodo di {name}() deve essere un numero intero da 1 in su',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() richiede due numeri interi da 1 in su, per esempio {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'riga {line}: {name}() richiede due numeri interi da 1 in su, per esempio {name}(10, 5)',
    '{name}() takes no length': '{name}() non accetta un periodo',
    'line {line}: {name}() takes no length': 'riga {line}: {name}() non accetta un periodo',
    '{name}() needs the whole bar, not one price': "{name}() richiede l'intera candela, non un solo prezzo",
    'line {line}: {name}() needs the whole bar, not one price':
      "riga {line}: {name}() richiede l'intera candela, non un solo prezzo",
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() richiede due numeri, per esempio bar.close e una media',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'riga {line}: {name}() richiede due numeri, per esempio bar.close e una media',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() richiede prima vero o falso, per esempio bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'riga {line}: {name}() richiede prima vero o falso, per esempio bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() richiede history: 'all' nello script",
    "line {line}: {name}() needs history: 'all' in the script":
      "riga {line}: {name}() richiede history: 'all' nello script",
    '{name}() has to be called exactly once for every bar':
      '{name}() va chiamata esattamente una volta per ogni candela',
    'line {line}: {name}() has to be called exactly once for every bar':
      'riga {line}: {name}() va chiamata esattamente una volta per ogni candela',
    '{name}() has to be made in "start"': '{name}() va creata in "start"',
    'line {line}: {name}() has to be made in "start"': 'riga {line}: {name}() va creata in "start"',
    '"start" has to return a function': '"start" deve restituire una funzione',
    'line {line}: "start" has to return a function': 'riga {line}: "start" deve restituire una funzione',
    'export default script({ … }) is missing': 'manca export default script({ … })',
    'line {line}: export default script({ … }) is missing': 'riga {line}: manca export default script({ … })',
    'a script cannot import anything else': "uno script non può importare nient'altro",
    'line {line}: a script cannot import anything else': "riga {line}: uno script non può importare nient'altro",
    'gives other values each time': 'dà ogni volta valori diversi',
    'line {line}: gives other values each time': 'riga {line}: dà ogni volta valori diversi',
    'From {author}': 'Autore: {author}',
    'it cannot be read': 'impossibile leggerlo',
    'has an error': 'contiene un errore',
    'needs a newer version of this page': 'richiede una versione più recente di questa pagina',
    'has a hidden sign, so something else could run than what is shown':
      'contiene un carattere nascosto, quindi potrebbe essere eseguito qualcosa di diverso da ciò che si vede',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'riga {line}: contiene un carattere nascosto, quindi potrebbe essere eseguito qualcosa di diverso da ciò che si vede',
    'a comment begins here, write a space after "<"': 'qui inizia un commento, inserisci uno spazio dopo "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'riga {line}: qui inizia un commento, inserisci uno spazio dopo "<"',
    'becomes a program of more than {size}': 'diventa un programma di oltre {size}',
    'line {line}: becomes a program of more than {size}': 'riga {line}: diventa un programma di oltre {size}',
    'its settings are not those of its text, save it again':
      'le sue impostazioni non sono quelle del suo testo, salvalo di nuovo',
    'line {line}: {problem}': 'riga {line}: {problem}',
    'stopped, too slow': 'interrotto, troppo lento',
    'cannot be read, look for a name that is declared twice or a bracket':
      'impossibile leggerlo, cerca un nome dichiarato due volte o una parentesi',
    'stopped by your broker': 'interrotto dal tuo broker',
    '{script} was running when the page closed. Start it again?':
      '{script} era in esecuzione quando la pagina si è chiusa. Riavviarlo?',
    'scripts are not available': 'gli script non sono disponibili',
    script: 'script',
    'script by {author}': 'script, autore: {author}',
    'no longer in your scripts': 'non è più tra i tuoi script',
  } satisfies Record<ScriptText, string>),
});
