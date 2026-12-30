import type { Language } from '../../types.ts';

export type { Language } from '../../types.ts';

const polish = Object.freeze({
  locale: 'pl',
  texts: Object.freeze({
    'My scripts': 'Moje skrypty',
    'not in this browser, perhaps on another device': 'nie ma go w tej przeglądarce, może jest na innym urządzeniu',
    Examples: 'Przykłady',
    Restore: 'Przywróć',
    'Back to the script': 'Wróć do skryptu',
    'There is no earlier version yet': 'Nie ma jeszcze wcześniejszej wersji',
    'larger than {size}': 'większy niż {size}',
    'The editor could not be loaded': 'Nie udało się wczytać edytora',
    'Script editor': 'Edytor skryptów',
    'Add to chart': 'Dodaj do wykresu',
    'Press Add to chart to see it': 'Naciśnij Dodaj do wykresu, aby go zobaczyć',
    'Version {version}': 'Wersja {version}',
    'not saved': 'niezapisane',
    Checking: 'Sprawdzanie',
    'Saved. The chart shows this version': 'Zapisano. Wykres pokazuje tę wersję',
    'Your text is saved. The chart still shows version {version}':
      'Tekst jest zapisany. Wykres nadal pokazuje wersję {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Tekst jest zapisany. Nie ma go jeszcze na wykresie z tego powodu',
    'The chart has no prices yet to try it with': 'Wykres nie ma jeszcze cen, na których można go wypróbować',
    '{script} was saved somewhere else': '{script} zapisano w innym miejscu',
    'This script was deleted somewhere else': 'Ten skrypt usunięto w innym miejscu',
    'Open that one': 'Otwórz tamten',
    'The other version is open': 'Otwarto tamtą wersję',
    'Your own copy. The script of {author} stays as it is': 'To twoja własna kopia. Skrypt {author} się nie zmieni',
    'Keep mine as a copy': 'Zachowaj mój jako kopię',
    'Tab indents. Escape, then Tab leaves the text': 'Tab robi wcięcie. Escape, a potem Tab wychodzi z tekstu',
    'There are no scripts in this file': 'W tym pliku nie ma skryptów',
    'more than {count} scripts': 'więcej niż {count} skryptów',
    Import: 'Importuj',
    'Stop the import': 'Zatrzymaj import',
    'Import ({count})': 'Importuj ({count})',
    Export: 'Eksportuj',
    'Export all': 'Eksportuj wszystkie',
    'already there': 'już jest',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'Skrypt innej osoby działa w sandboxie. Widzi ceny z wykresu i ustawienia, które mu podasz, a nic z twojego konta',
    'Not deleted, because they were changed since: {count}': 'Nie usunięto, bo zostały potem zmienione: {count}',
    'and {count} more': 'i jeszcze {count}',
    'Not imported: {problem}': 'Pominięto: {problem}',
    'Imported: {count}': 'Zaimportowano: {count}',
    'Imported: {count} of {all}': 'Zaimportowano: {count} z {all}',
    'Imported: {count}, with an error: {failed}': 'Zaimportowano: {count}, z błędem: {failed}',
    'This script': 'Ten skrypt',
    'Change its name in the text': 'Zmień nazwę w tekście',
    'This name does not work': 'Tej nazwy nie można użyć',
    'Not deleted. {problem}': 'Nie usunięto. {problem}',
    '{script} deleted': 'Usunięto {script}',
    'This text is only on this page until you save it': 'Ten tekst jest tylko na tej stronie, dopóki go nie zapiszesz',
    Functions: 'Funkcje',
    'What a bar has': 'Co ma świeca',
    'Copy for an AI': 'Kopiuj dla AI',
    'Copied. Paste it into your AI and write what you want': 'Skopiowano. Wklej do swojego AI i napisz, czego chcesz',
    'Nothing can be copied here, so it is a file now': 'Tu nie da się kopiować, więc zapisano to w pliku',
    'Your scripts are only in this browser': 'Twoje skrypty są tylko w tej przeglądarce',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'Przeglądarka może je usunąć: przy czyszczeniu danych, a Safari także, gdy przez 7 dni nic tu nie klikniesz ani nie wpiszesz. Wyeksportuj to, co chcesz zachować',
    'Your scripts could not be loaded. Nothing was deleted': 'Nie udało się wczytać skryptów. Nic nie zostało usunięte',
    'only in this browser yet': 'na razie tylko w tej przeglądarce',
    'Only in this browser yet: {count}': 'Na razie tylko w tej przeglądarce: {count}',
    'Go back to version {version}': 'Wróć do wersji {version}',
    'On this chart {input} stays at {value}': 'Na tym wykresie {input} zostaje: {value}',
    'Exported: {count}': 'Wyeksportowano: {count}',
    '{name}() needs a number, for example bar.close': '{name}() potrzebuje liczby, na przykład bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'wiersz {line}: {name}() potrzebuje liczby, na przykład bar.close',
    '{name}() needs a whole number from 1 on as its length':
      '{name}() potrzebuje długości, która jest liczbą całkowitą od 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'wiersz {line}: {name}() potrzebuje długości, która jest liczbą całkowitą od 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() potrzebuje dwóch liczb całkowitych od 1, na przykład {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'wiersz {line}: {name}() potrzebuje dwóch liczb całkowitych od 1, na przykład {name}(10, 5)',
    '{name}() takes no length': '{name}() nie przyjmuje długości',
    'line {line}: {name}() takes no length': 'wiersz {line}: {name}() nie przyjmuje długości',
    '{name}() needs the whole bar, not one price': '{name}() potrzebuje całej świecy, a nie jednej ceny',
    'line {line}: {name}() needs the whole bar, not one price':
      'wiersz {line}: {name}() potrzebuje całej świecy, a nie jednej ceny',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() potrzebuje dwóch liczb, na przykład bar.close i średniej',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'wiersz {line}: {name}() potrzebuje dwóch liczb, na przykład bar.close i średniej',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() potrzebuje najpierw prawdy lub fałszu, na przykład bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'wiersz {line}: {name}() potrzebuje najpierw prawdy lub fałszu, na przykład bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() wymaga history: 'all' w skrypcie",
    "line {line}: {name}() needs history: 'all' in the script":
      "wiersz {line}: {name}() wymaga history: 'all' w skrypcie",
    '{name}() has to be called exactly once for every bar':
      '{name}() musi być wywołana dokładnie raz dla każdej świecy',
    'line {line}: {name}() has to be called exactly once for every bar':
      'wiersz {line}: {name}() musi być wywołana dokładnie raz dla każdej świecy',
    '{name}() has to be made in "start"': '{name}() trzeba utworzyć w "start"',
    'line {line}: {name}() has to be made in "start"': 'wiersz {line}: {name}() trzeba utworzyć w "start"',
    '"start" has to return a function': '"start" musi zwrócić funkcję',
    'line {line}: "start" has to return a function': 'wiersz {line}: "start" musi zwrócić funkcję',
    'export default script({ … }) is missing': 'brakuje export default script({ … })',
    'line {line}: export default script({ … }) is missing': 'wiersz {line}: brakuje export default script({ … })',
    'a script cannot import anything else': 'skrypt nie może importować niczego innego',
    'line {line}: a script cannot import anything else': 'wiersz {line}: skrypt nie może importować niczego innego',
    'gives other values each time': 'za każdym razem daje inne wartości',
    'line {line}: gives other values each time': 'wiersz {line}: za każdym razem daje inne wartości',
    'From {author}': 'Od: {author}',
    'it cannot be read': 'nie można go odczytać',
    'has an error': 'ma błąd',
    'needs a newer version of this page': 'wymaga nowszej wersji tej strony',
    'has a hidden sign, so something else could run than what is shown':
      'ma ukryty znak, więc mogłoby działać coś innego, niż widać',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'wiersz {line}: ma ukryty znak, więc mogłoby działać coś innego, niż widać',
    'a comment begins here, write a space after "<"': 'tutaj zaczyna się komentarz, wstaw spację po "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'wiersz {line}: tutaj zaczyna się komentarz, wstaw spację po "<"',
    'becomes a program of more than {size}': 'daje program większy niż {size}',
    'line {line}: becomes a program of more than {size}': 'wiersz {line}: daje program większy niż {size}',
    'its settings are not those of its text, save it again':
      'jego ustawienia nie zgadzają się z jego tekstem, zapisz go ponownie',
    'line {line}: {problem}': 'wiersz {line}: {problem}',
    'stopped, too slow': 'zatrzymany, za wolny',
    'cannot be read, look for a name that is declared twice or a bracket':
      'nie można go odczytać, poszukaj nazwy zadeklarowanej dwa razy albo brakującego nawiasu',
    'stopped by your broker': 'zatrzymany przez brokera',
    '{script} was running when the page closed. Start it again?':
      'Skrypt {script} działał, gdy strona się zamknęła. Uruchomić go ponownie?',
    'scripts are not available': 'skrypty są niedostępne',
    script: 'skrypt',
    'script by {author}': 'skrypt, autor: {author}',
    'no longer in your scripts': 'nie ma go już w twoich skryptach',
  }),
});

/** What only the scripts say. A page puts it over the texts of the chart. */
export const pl: Language = polish;

/** Each text of the scripts that the chart has not, in English: a key of `texts` in a `Language`. */
export type ScriptText = keyof typeof polish.texts;
