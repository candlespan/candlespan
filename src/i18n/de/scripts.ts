import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in German. A page puts it over the texts of the chart. */
export const de: Language = Object.freeze({
  locale: 'de',
  texts: Object.freeze({
    'My scripts': 'Meine Skripte',
    'not in this browser, perhaps on another device': 'nicht in diesem Browser, vielleicht auf einem anderen Gerät',
    Examples: 'Beispiele',
    Restore: 'Wiederherstellen',
    'Back to the script': 'Zurück zum Skript',
    'There is no earlier version yet': 'Es gibt noch keine frühere Version',
    'larger than {size}': 'größer als {size}',
    'The editor could not be loaded': 'Der Editor konnte nicht geladen werden',
    'Script editor': 'Skript-Editor',
    'Add to chart': 'Zum Chart hinzufügen',
    'Press Add to chart to see it': 'Wählen Sie „Zum Chart hinzufügen“, um es zu sehen',
    'Version {version}': 'Version {version}',
    'not saved': 'nicht gespeichert',
    Checking: 'Wird geprüft',
    'Saved. The chart shows this version': 'Gespeichert. Der Chart zeigt diese Version',
    'Your text is saved. The chart still shows version {version}':
      'Ihr Text ist gespeichert. Der Chart zeigt noch Version {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Ihr Text ist gespeichert. Er ist aus folgendem Grund noch nicht im Chart',
    'The chart has no prices yet to try it with': 'Der Chart hat noch keine Kurse, um es damit zu testen',
    '{script} was saved somewhere else': '{script} wurde an anderer Stelle gespeichert',
    'This script was deleted somewhere else': 'Dieses Skript wurde an anderer Stelle gelöscht',
    'Open that one': 'Andere Version öffnen',
    'The other version is open': 'Die andere Version ist geöffnet',
    'Your own copy. The script of {author} stays as it is':
      'Ihre eigene Kopie. Das Skript von {author} bleibt, wie es ist',
    'Keep mine as a copy': 'Meine als Kopie behalten',
    'Tab indents. Escape, then Tab leaves the text': 'Tab rückt ein. Escape, dann Tab verlässt den Text',
    'There are no scripts in this file': 'In dieser Datei sind keine Skripte',
    'more than {count} scripts': 'mehr als {count} Skripte',
    Import: 'Importieren',
    'Stop the import': 'Import anhalten',
    'Import ({count})': 'Importieren ({count})',
    Export: 'Exportieren',
    'Export all': 'Alle exportieren',
    'already there': 'schon vorhanden',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'Ein Skript von einer anderen Person läuft in einer Sandbox. Es sieht die Kurse des Charts und die Einstellungen, die Sie ihm geben, und nichts von Ihrem Konto',
    'Not deleted, because they were changed since: {count}': 'Nicht gelöscht, weil seitdem geändert: {count}',
    'and {count} more': 'und {count} weitere',
    'Not imported: {problem}': 'Nicht importiert: {problem}',
    'Imported: {count}': 'Importiert: {count}',
    'Imported: {count} of {all}': 'Importiert: {count} von {all}',
    'Imported: {count}, with an error: {failed}': 'Importiert: {count}, mit Fehler: {failed}',
    'This script': 'Dieses Skript',
    'Change its name in the text': 'Den Namen im Text ändern',
    'This name does not work': 'Dieser Name ist nicht möglich',
    'Not deleted. {problem}': 'Nicht gelöscht. {problem}',
    '{script} deleted': '{script} gelöscht',
    'This text is only on this page until you save it': 'Dieser Text ist nur auf dieser Seite, bis Sie ihn speichern',
    Functions: 'Funktionen',
    'What a bar has': 'Was eine Kerze enthält',
    'Copy for an AI': 'Für eine KI kopieren',
    'Copied. Paste it into your AI and write what you want':
      'Kopiert. Fügen Sie es in Ihre KI ein und schreiben Sie, was Sie möchten',
    'Nothing can be copied here, so it is a file now':
      'Hier kann nichts kopiert werden, deshalb ist es jetzt eine Datei',
    'Your scripts are only in this browser': 'Ihre Skripte sind nur in diesem Browser',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'Der Browser kann sie löschen: wenn seine Daten gelöscht werden, und Safari auch, wenn Sie hier 7 Tage lang nichts angeklickt oder getippt haben. Exportieren Sie, was Sie behalten möchten',
    'Your scripts could not be loaded. Nothing was deleted':
      'Ihre Skripte konnten nicht geladen werden. Es wurde nichts gelöscht',
    'only in this browser yet': 'bisher nur in diesem Browser',
    'Only in this browser yet: {count}': 'Bisher nur in diesem Browser: {count}',
    'Go back to version {version}': 'Zurück zu Version {version}',
    'On this chart {input} stays at {value}': 'In diesem Chart bleibt {input}: {value}',
    'Exported: {count}': 'Exportiert: {count}',
    '{name}() needs a number, for example bar.close': '{name}() braucht eine Zahl, zum Beispiel bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'Zeile {line}: {name}() braucht eine Zahl, zum Beispiel bar.close',
    '{name}() needs a whole number from 1 on as its length': '{name}() braucht als Länge eine ganze Zahl ab 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'Zeile {line}: {name}() braucht als Länge eine ganze Zahl ab 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() braucht zwei ganze Zahlen ab 1, zum Beispiel {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'Zeile {line}: {name}() braucht zwei ganze Zahlen ab 1, zum Beispiel {name}(10, 5)',
    '{name}() takes no length': '{name}() nimmt keine Länge an',
    'line {line}: {name}() takes no length': 'Zeile {line}: {name}() nimmt keine Länge an',
    '{name}() needs the whole bar, not one price': '{name}() braucht die ganze Kerze, nicht einen einzelnen Kurs',
    'line {line}: {name}() needs the whole bar, not one price':
      'Zeile {line}: {name}() braucht die ganze Kerze, nicht einen einzelnen Kurs',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() braucht zwei Zahlen, zum Beispiel bar.close und einen Durchschnitt',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'Zeile {line}: {name}() braucht zwei Zahlen, zum Beispiel bar.close und einen Durchschnitt',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() braucht zuerst true oder false, zum Beispiel bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'Zeile {line}: {name}() braucht zuerst true oder false, zum Beispiel bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() braucht history: 'all' im Skript",
    "line {line}: {name}() needs history: 'all' in the script":
      "Zeile {line}: {name}() braucht history: 'all' im Skript",
    '{name}() has to be called exactly once for every bar':
      '{name}() muss für jede Kerze genau einmal aufgerufen werden',
    'line {line}: {name}() has to be called exactly once for every bar':
      'Zeile {line}: {name}() muss für jede Kerze genau einmal aufgerufen werden',
    '{name}() has to be made in "start"': '{name}() muss in "start" erstellt werden',
    'line {line}: {name}() has to be made in "start"': 'Zeile {line}: {name}() muss in "start" erstellt werden',
    '"start" has to return a function': '"start" muss eine Funktion zurückgeben',
    'line {line}: "start" has to return a function': 'Zeile {line}: "start" muss eine Funktion zurückgeben',
    'export default script({ … }) is missing': 'export default script({ … }) fehlt',
    'line {line}: export default script({ … }) is missing': 'Zeile {line}: export default script({ … }) fehlt',
    'a script cannot import anything else': 'ein Skript kann nichts anderes importieren',
    'line {line}: a script cannot import anything else': 'Zeile {line}: ein Skript kann nichts anderes importieren',
    'gives other values each time': 'liefert jedes Mal andere Werte',
    'line {line}: gives other values each time': 'Zeile {line}: liefert jedes Mal andere Werte',
    'From {author}': 'Von {author}',
    'it cannot be read': 'es kann nicht gelesen werden',
    'has an error': 'hat einen Fehler',
    'needs a newer version of this page': 'benötigt eine neuere Version dieser Seite',
    'has a hidden sign, so something else could run than what is shown':
      'enthält ein verstecktes Zeichen, es könnte also etwas anderes laufen als angezeigt',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'Zeile {line}: enthält ein verstecktes Zeichen, es könnte also etwas anderes laufen als angezeigt',
    'a comment begins here, write a space after "<"': 'hier beginnt ein Kommentar, setzen Sie ein Leerzeichen nach "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'Zeile {line}: hier beginnt ein Kommentar, setzen Sie ein Leerzeichen nach "<"',
    'becomes a program of more than {size}': 'ergibt ein Programm von mehr als {size}',
    'line {line}: becomes a program of more than {size}': 'Zeile {line}: ergibt ein Programm von mehr als {size}',
    'its settings are not those of its text, save it again':
      'die Einstellungen stimmen nicht mit dem Text überein, speichern Sie es erneut',
    'line {line}: {problem}': 'Zeile {line}: {problem}',
    'stopped, too slow': 'angehalten, zu langsam',
    'cannot be read, look for a name that is declared twice or a bracket':
      'kann nicht gelesen werden, suchen Sie nach einem doppelt deklarierten Namen oder einer Klammer',
    'stopped by your broker': 'von Ihrem Broker angehalten',
    '{script} was running when the page closed. Start it again?':
      '{script} lief, als die Seite geschlossen wurde. Neu starten?',
    'scripts are not available': 'Skripte sind nicht verfügbar',
    script: 'Skript',
    'script by {author}': 'Skript von {author}',
    'no longer in your scripts': 'nicht mehr in Ihren Skripten',
  } satisfies Record<ScriptText, string>),
});
