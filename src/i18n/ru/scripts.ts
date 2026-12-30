import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Russian. A page puts it over the texts of the chart. */
export const ru: Language = Object.freeze({
  locale: 'ru',
  texts: Object.freeze({
    'My scripts': 'Мои скрипты',
    'not in this browser, perhaps on another device': 'в этом браузере его нет, возможно, он на другом устройстве',
    Examples: 'Примеры',
    Restore: 'Восстановить',
    'Back to the script': 'Назад к скрипту',
    'There is no earlier version yet': 'Более ранней версии пока нет',
    'larger than {size}': 'больше {size}',
    'The editor could not be loaded': 'Не удалось загрузить редактор',
    'Script editor': 'Редактор скриптов',
    'Add to chart': 'Добавить на график',
    'Press Add to chart to see it': 'Чтобы увидеть его, нажмите «Добавить на график»',
    'Version {version}': 'Версия {version}',
    'not saved': 'не сохранено',
    Checking: 'Проверка',
    'Saved. The chart shows this version': 'Сохранено. График показывает эту версию',
    'Your text is saved. The chart still shows version {version}':
      'Текст сохранен. График все еще показывает версию {version}',
    'Your text is saved. It is not on the chart yet, because of this':
      'Текст сохранен. На графике его пока нет по этой причине',
    'The chart has no prices yet to try it with': 'На графике пока нет цен, чтобы его проверить',
    '{script} was saved somewhere else': '{script}: сохранено в другом месте',
    'This script was deleted somewhere else': 'Этот скрипт удален в другом месте',
    'Open that one': 'Открыть ту версию',
    'The other version is open': 'Открыта другая версия',
    'Your own copy. The script of {author} stays as it is':
      'Это ваша собственная копия. Скрипт автора {author} не изменится',
    'Keep mine as a copy': 'Оставить мой как копию',
    'Tab indents. Escape, then Tab leaves the text': 'Tab делает отступ. Escape, затем Tab выводит из текста',
    'There are no scripts in this file': 'В этом файле нет скриптов',
    'more than {count} scripts': 'скриптов больше {count}',
    Import: 'Импорт',
    'Stop the import': 'Остановить импорт',
    'Import ({count})': 'Импорт ({count})',
    Export: 'Экспорт',
    'Export all': 'Экспорт всех',
    'already there': 'уже есть',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'Скрипт другого человека работает в песочнице. Он видит цены графика и настройки, которые вы ему задаете, и ничего из вашего аккаунта',
    'Not deleted, because they were changed since: {count}': 'Не удалено, так как с тех пор изменено: {count}',
    'and {count} more': 'и еще {count}',
    'Not imported: {problem}': 'Не импортировано: {problem}',
    'Imported: {count}': 'Импортировано: {count}',
    'Imported: {count} of {all}': 'Импортировано: {count} из {all}',
    'Imported: {count}, with an error: {failed}': 'Импортировано: {count}, с ошибкой: {failed}',
    'This script': 'Этот скрипт',
    'Change its name in the text': 'Измените его название в тексте',
    'This name does not work': 'Это название не подходит',
    'Not deleted. {problem}': 'Не удалено. {problem}',
    '{script} deleted': 'Удалено: {script}',
    'This text is only on this page until you save it':
      'Этот текст есть только на этой странице, пока вы его не сохраните',
    Functions: 'Функции',
    'What a bar has': 'Что есть у бара',
    'Copy for an AI': 'Копировать для ИИ',
    'Copied. Paste it into your AI and write what you want':
      'Скопировано. Вставьте в свой ИИ и напишите, что вам нужно',
    'Nothing can be copied here, so it is a file now': 'Копировать здесь нельзя, поэтому сохранено в файл',
    'Your scripts are only in this browser': 'Ваши скрипты есть только в этом браузере',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'Браузер может их удалить: при очистке его данных, а Safari еще и тогда, когда вы 7 дней ничего здесь не нажимали и не вводили. Экспортируйте то, что хотите сохранить',
    'Your scripts could not be loaded. Nothing was deleted': 'Не удалось загрузить ваши скрипты. Ничего не удалено',
    'only in this browser yet': 'пока только в этом браузере',
    'Only in this browser yet: {count}': 'Пока только в этом браузере: {count}',
    'Go back to version {version}': 'Вернуться к версии {version}',
    'On this chart {input} stays at {value}': 'На этом графике остается прежнее значение, {input}: {value}',
    'Exported: {count}': 'Экспортировано: {count}',
    '{name}() needs a number, for example bar.close': 'для {name}() нужно число, например bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'строка {line}: для {name}() нужно число, например bar.close',
    '{name}() needs a whole number from 1 on as its length': 'для {name}() нужен период: целое число от 1',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'строка {line}: для {name}() нужен период: целое число от 1',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'для {name}() нужны два целых числа от 1, например {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'строка {line}: для {name}() нужны два целых числа от 1, например {name}(10, 5)',
    '{name}() takes no length': '{name}() не принимает период',
    'line {line}: {name}() takes no length': 'строка {line}: {name}() не принимает период',
    '{name}() needs the whole bar, not one price': 'для {name}() нужен весь бар, а не одна цена',
    'line {line}: {name}() needs the whole bar, not one price':
      'строка {line}: для {name}() нужен весь бар, а не одна цена',
    '{name}() needs two numbers, for example bar.close and an average':
      'для {name}() нужны два числа, например bar.close и средняя',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'строка {line}: для {name}() нужны два числа, например bar.close и средняя',
    '{name}() needs true or false first, for example bar.close > bar.open':
      'для {name}() первым нужно true или false, например bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'строка {line}: для {name}() первым нужно true или false, например bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "для {name}() в скрипте нужно history: 'all'",
    "line {line}: {name}() needs history: 'all' in the script":
      "строка {line}: для {name}() в скрипте нужно history: 'all'",
    '{name}() has to be called exactly once for every bar': '{name}() нужно вызывать ровно один раз для каждого бара',
    'line {line}: {name}() has to be called exactly once for every bar':
      'строка {line}: {name}() нужно вызывать ровно один раз для каждого бара',
    '{name}() has to be made in "start"': '{name}() нужно создать в "start"',
    'line {line}: {name}() has to be made in "start"': 'строка {line}: {name}() нужно создать в "start"',
    '"start" has to return a function': '"start" должен вернуть функцию',
    'line {line}: "start" has to return a function': 'строка {line}: "start" должен вернуть функцию',
    'export default script({ … }) is missing': 'не хватает export default script({ … })',
    'line {line}: export default script({ … }) is missing': 'строка {line}: не хватает export default script({ … })',
    'a script cannot import anything else': 'скрипт не может импортировать ничего другого',
    'line {line}: a script cannot import anything else': 'строка {line}: скрипт не может импортировать ничего другого',
    'gives other values each time': 'каждый раз дает другие значения',
    'line {line}: gives other values each time': 'строка {line}: каждый раз дает другие значения',
    'From {author}': 'Автор: {author}',
    'it cannot be read': 'не удается прочитать',
    'has an error': 'содержит ошибку',
    'needs a newer version of this page': 'нужна более новая версия этой страницы',
    'has a hidden sign, so something else could run than what is shown':
      'содержит скрытый символ, поэтому может выполняться не то, что показано',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'строка {line}: содержит скрытый символ, поэтому может выполняться не то, что показано',
    'a comment begins here, write a space after "<"': 'здесь начинается комментарий, поставьте пробел после "<"',
    'line {line}: a comment begins here, write a space after "<"':
      'строка {line}: здесь начинается комментарий, поставьте пробел после "<"',
    'becomes a program of more than {size}': 'превращается в программу больше {size}',
    'line {line}: becomes a program of more than {size}': 'строка {line}: превращается в программу больше {size}',
    'its settings are not those of its text, save it again':
      'его настройки не совпадают с его текстом, сохраните его еще раз',
    'line {line}: {problem}': 'строка {line}: {problem}',
    'stopped, too slow': 'остановлен, слишком медленный',
    'cannot be read, look for a name that is declared twice or a bracket':
      'не удается прочитать, поищите дважды объявленное имя или ошибку в скобках',
    'stopped by your broker': 'остановлен вашим брокером',
    '{script} was running when the page closed. Start it again?':
      'Скрипт {script} работал, когда страница закрылась. Запустить его снова?',
    'scripts are not available': 'скрипты недоступны',
    script: 'скрипт',
    'script by {author}': 'скрипт, автор: {author}',
    'no longer in your scripts': 'его больше нет в ваших скриптах',
  } satisfies Record<ScriptText, string>),
});
