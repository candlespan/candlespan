import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in French. A page puts it over the texts of the chart. */
export const fr: Language = Object.freeze({
  locale: 'fr',
  texts: Object.freeze({
    'My scripts': 'Mes scripts',
    'not in this browser, perhaps on another device': 'pas dans ce navigateur, peut-être sur un autre appareil',
    Examples: 'Exemples',
    Restore: 'Restaurer',
    'Back to the script': 'Revenir au script',
    'There is no earlier version yet': "Il n'y a pas encore de version antérieure",
    'larger than {size}': 'dépasse {size}',
    'The editor could not be loaded': "L'éditeur n'a pas pu être chargé",
    'Script editor': 'Éditeur de scripts',
    'Add to chart': 'Ajouter au graphique',
    'Press Add to chart to see it': 'Appuyez sur « Ajouter au graphique » pour le voir',
    'Version {version}': 'Version {version}',
    'not saved': 'non enregistré',
    Checking: 'Vérification',
    'Saved. The chart shows this version': 'Enregistré. Le graphique affiche cette version',
    'Your text is saved. The chart still shows version {version}':
      'Votre texte est enregistré. Le graphique affiche encore la version {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      "Votre texte est enregistré. Il n'est pas encore sur le graphique, pour cette raison",
    'The chart has no prices yet to try it with': "Le graphique n'a pas encore de prix pour l'essayer",
    '{script} was saved somewhere else': '{script} a été enregistré ailleurs',
    'This script was deleted somewhere else': 'Ce script a été supprimé ailleurs',
    'Open that one': "Ouvrir l'autre",
    'The other version is open': "L'autre version est ouverte",
    'Your own copy. The script of {author} stays as it is':
      "Votre propre copie. L'original reste tel quel, auteur : {author}",
    'Keep mine as a copy': 'Garder le mien comme copie',
    'Tab indents. Escape, then Tab leaves the text': 'Tab met en retrait. Échap, puis Tab quitte le texte',
    'There are no scripts in this file': 'Ce fichier ne contient aucun script',
    'more than {count} scripts': 'scripts : plus de {count}',
    Import: 'Importer',
    'Stop the import': "Arrêter l'importation",
    'Import ({count})': 'Importer ({count})',
    Export: 'Exporter',
    'Export all': 'Tout exporter',
    'already there': 'déjà présent',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      "Le script d'une autre personne s'exécute dans une sandbox. Il voit les prix du graphique et les paramètres que vous lui donnez, et rien de votre compte",
    'Not deleted, because they were changed since: {count}': 'Non supprimés, car modifiés depuis : {count}',
    'and {count} more': 'et {count} de plus',
    'Not imported: {problem}': 'Non importé : {problem}',
    'Imported: {count}': 'Importés : {count}',
    'Imported: {count} of {all}': 'Importés : {count} sur {all}',
    'Imported: {count}, with an error: {failed}': 'Importés : {count}, avec une erreur : {failed}',
    'This script': 'Ce script',
    'Change its name in the text': 'Modifiez son nom dans le texte',
    'This name does not work': 'Ce nom ne peut pas être utilisé',
    'Not deleted. {problem}': 'Non supprimé. {problem}',
    '{script} deleted': 'Supprimé : {script}',
    'This text is only on this page until you save it':
      "Ce texte n'existe que sur cette page tant que vous ne l'enregistrez pas",
    Functions: 'Fonctions',
    'What a bar has': "Contenu d'une bougie",
    'Copy for an AI': 'Copier pour une IA',
    'Copied. Paste it into your AI and write what you want':
      'Copié. Collez-le dans votre IA et écrivez ce que vous voulez',
    'Nothing can be copied here, so it is a file now': "Impossible de copier ici, c'est donc maintenant un fichier",
    'Your scripts are only in this browser': 'Vos scripts sont seulement dans ce navigateur',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      "Le navigateur peut les supprimer : quand ses données sont effacées, et Safari aussi quand vous n'avez ni cliqué ni écrit ici pendant 7 jours. Exportez ce que vous voulez garder",
    'Your scripts could not be loaded. Nothing was deleted':
      "Vos scripts n'ont pas pu être chargés. Rien n'a été supprimé",
    'only in this browser yet': "seulement dans ce navigateur pour l'instant",
    'Only in this browser yet: {count}': "Seulement dans ce navigateur pour l'instant : {count}",
    'Go back to version {version}': 'Revenir à la version {version}',
    'On this chart {input} stays at {value}': 'Sur ce graphique, {input} reste à {value}',
    'Exported: {count}': 'Exportés : {count}',
    '{name}() needs a number, for example bar.close': "{name}() a besoin d'un nombre, par exemple bar.close",
    'line {line}: {name}() needs a number, for example bar.close':
      "ligne {line} : {name}() a besoin d'un nombre, par exemple bar.close",
    '{name}() needs a whole number from 1 on as its length':
      'la période de {name}() doit être un nombre entier à partir de 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'ligne {line} : la période de {name}() doit être un nombre entier à partir de 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() a besoin de deux nombres entiers à partir de 1, par exemple {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'ligne {line} : {name}() a besoin de deux nombres entiers à partir de 1, par exemple {name}(10, 5)',
    '{name}() takes no length': "{name}() n'accepte pas de période",
    'line {line}: {name}() takes no length': "ligne {line} : {name}() n'accepte pas de période",
    '{name}() needs the whole bar, not one price': "{name}() a besoin de la bougie entière, pas d'un seul prix",
    'line {line}: {name}() needs the whole bar, not one price':
      "ligne {line} : {name}() a besoin de la bougie entière, pas d'un seul prix",
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() a besoin de deux nombres, par exemple bar.close et une moyenne',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'ligne {line} : {name}() a besoin de deux nombres, par exemple bar.close et une moyenne',
    '{name}() needs true or false first, for example bar.close > bar.open':
      "{name}() a d'abord besoin de vrai ou faux, par exemple bar.close > bar.open",
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      "ligne {line} : {name}() a d'abord besoin de vrai ou faux, par exemple bar.close > bar.open",
    "{name}() needs history: 'all' in the script": "{name}() a besoin de history: 'all' dans le script",
    "line {line}: {name}() needs history: 'all' in the script":
      "ligne {line} : {name}() a besoin de history: 'all' dans le script",
    '{name}() has to be called exactly once for every bar':
      '{name}() doit être appelée exactement une fois pour chaque bougie',
    'line {line}: {name}() has to be called exactly once for every bar':
      'ligne {line} : {name}() doit être appelée exactement une fois pour chaque bougie',
    '{name}() has to be made in "start"': '{name}() doit être créée dans "start"',
    'line {line}: {name}() has to be made in "start"': 'ligne {line} : {name}() doit être créée dans "start"',
    '"start" has to return a function': '"start" doit renvoyer une fonction',
    'line {line}: "start" has to return a function': 'ligne {line} : "start" doit renvoyer une fonction',
    'export default script({ … }) is missing': 'export default script({ … }) est absent',
    'line {line}: export default script({ … }) is missing': 'ligne {line} : export default script({ … }) est absent',
    'a script cannot import anything else': "un script ne peut rien importer d'autre",
    'line {line}: a script cannot import anything else': "ligne {line} : un script ne peut rien importer d'autre",
    'gives other values each time': 'donne chaque fois des valeurs différentes',
    'line {line}: gives other values each time': 'ligne {line} : donne chaque fois des valeurs différentes',
    'From {author}': 'Auteur : {author}',
    'it cannot be read': 'lecture impossible',
    'has an error': 'contient une erreur',
    'needs a newer version of this page': 'nécessite une version plus récente de cette page',
    'has a hidden sign, so something else could run than what is shown':
      "contient un caractère caché, ce qui s'exécute pourrait donc différer de ce qui est affiché",
    'line {line}: has a hidden sign, so something else could run than what is shown':
      "ligne {line} : contient un caractère caché, ce qui s'exécute pourrait donc différer de ce qui est affiché",
    'a comment begins here, write a space after "<"': 'un commentaire commence ici, mettez une espace après "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'ligne {line} : un commentaire commence ici, mettez une espace après "<"',
    'becomes a program of more than {size}': 'donne un programme de plus de {size}',
    'line {line}: becomes a program of more than {size}': 'ligne {line} : donne un programme de plus de {size}',
    'its settings are not those of its text, save it again':
      'ses paramètres ne sont pas ceux de son texte, enregistrez-le de nouveau',
    'line {line}: {problem}': 'ligne {line} : {problem}',
    'stopped, too slow': 'arrêté, trop lent',
    'cannot be read, look for a name that is declared twice or a bracket':
      'lecture impossible, cherchez un nom déclaré deux fois ou une parenthèse',
    'stopped by your broker': 'arrêté par votre courtier',
    '{script} was running when the page closed. Start it again?':
      "{script} était en cours d'exécution quand la page s'est fermée. Le relancer ?",
    'scripts are not available': 'les scripts ne sont pas disponibles',
    script: 'script',
    'script by {author}': 'script, auteur : {author}',
    'no longer in your scripts': "n'est plus dans vos scripts",
  } satisfies Record<ScriptText, string>),
});
