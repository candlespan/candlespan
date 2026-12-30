import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Japanese. A page puts it over the texts of the chart. */
export const ja: Language = Object.freeze({
  locale: 'ja',
  texts: Object.freeze({
    'My scripts': 'マイスクリプト',
    'not in this browser, perhaps on another device': 'このブラウザにはありません。別のデバイスにある可能性があります',
    Examples: 'サンプル',
    Restore: '復元',
    'Back to the script': 'スクリプトに戻る',
    'There is no earlier version yet': '以前のバージョンはまだありません',
    'larger than {size}': '{size}を超えています',
    'The editor could not be loaded': 'エディターを読み込めませんでした',
    'Script editor': 'スクリプトエディター',
    'Add to chart': 'チャートに追加',
    'Press Add to chart to see it': '表示するには「チャートに追加」を押してください',
    'Version {version}': 'バージョン{version}',
    'not saved': '未保存',
    Checking: '確認中',
    'Saved. The chart shows this version': '保存しました。チャートにはこのバージョンが表示されています',
    'Your text is saved. The chart still shows version {version}':
      'テキストは保存されました。チャートの表示はバージョン{version}のままです',
    'Your text is saved. It is not on the chart yet, because of this':
      'テキストは保存されました。次の理由により、まだチャートに表示されていません',
    'The chart has no prices yet to try it with': '試すための価格がまだチャートにありません',
    '{script} was saved somewhere else': '{script}は別の場所で保存されました',
    'This script was deleted somewhere else': 'このスクリプトは別の場所で削除されました',
    'Open that one': 'そのバージョンを開く',
    'The other version is open': 'もう一方のバージョンを開きました',
    'Your own copy. The script of {author} stays as it is':
      'これはご自身用のコピーです。{author}のスクリプトは変更されません',
    'Keep mine as a copy': '自分のバージョンをコピーとして残す',
    'Tab indents. Escape, then Tab leaves the text': 'Tabで字下げします。Escapeの後にTabを押すとテキストから移動します',
    'There are no scripts in this file': 'このファイルにスクリプトはありません',
    'more than {count} scripts': 'スクリプトが{count}件を超えています',
    Import: 'インポート',
    'Stop the import': 'インポートを中止',
    'Import ({count})': 'インポート（{count}）',
    Export: 'エクスポート',
    'Export all': 'すべてエクスポート',
    'already there': '追加済み',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      '他の人が作成したスクリプトはサンドボックス内で動作します。スクリプトが参照できるのはチャートの価格とご自身が指定した設定だけで、口座の情報は一切参照できません',
    'Not deleted, because they were changed since: {count}': 'その後変更されたため削除しなかったもの：{count}',
    'and {count} more': '他{count}件',
    'Not imported: {problem}': 'インポートされませんでした：{problem}',
    'Imported: {count}': 'インポート済み：{count}',
    'Imported: {count} of {all}': 'インポート済み：{count}/{all}',
    'Imported: {count}, with an error: {failed}': 'インポート済み：{count}、うちエラーあり：{failed}',
    'This script': 'このスクリプト',
    'Change its name in the text': '名前はテキスト内で変更してください',
    'This name does not work': 'この名前は使用できません',
    'Not deleted. {problem}': '削除されていません。{problem}',
    '{script} deleted': '{script}を削除しました',
    'This text is only on this page until you save it': '保存するまで、このテキストはこのページにしかありません',
    Functions: '関数',
    'What a bar has': '足が持つデータ',
    'Copy for an AI': 'AI用にコピー',
    'Copied. Paste it into your AI and write what you want':
      'コピーしました。お使いのAIに貼り付けて、作りたい内容を書いてください',
    'Nothing can be copied here, so it is a file now': 'ここではコピーできないため、ファイルとして保存しました',
    'Your scripts are only in this browser': 'スクリプトはこのブラウザにのみ保存されています',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'ブラウザがスクリプトを削除することがあります。閲覧データを消去したときに削除されるほか、Safariではここで7日間クリックも入力もしなかった場合にも削除されます。残したいものはエクスポートしてください',
    'Your scripts could not be loaded. Nothing was deleted': 'スクリプトを読み込めませんでした。何も削除されていません',
    'only in this browser yet': '現在はこのブラウザのみ',
    'Only in this browser yet: {count}': '現在はこのブラウザのみ：{count}',
    'Go back to version {version}': 'バージョン{version}に戻す',
    'On this chart {input} stays at {value}': 'このチャートでは{input}は{value}のままです',
    'Exported: {count}': 'エクスポート済み：{count}',
    '{name}() needs a number, for example bar.close': '{name}()には数値が必要です（例：bar.close）',
    'line {line}: {name}() needs a number, for example bar.close':
      '{line}行目：{name}()には数値が必要です（例：bar.close）',
    '{name}() needs a whole number from 1 on as its length': '{name}()の期間には1以上の整数が必要です',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      '{line}行目：{name}()の期間には1以上の整数が必要です',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}()には1以上の整数が2つ必要です（例：{name}(10, 5)）',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{line}行目：{name}()には1以上の整数が2つ必要です（例：{name}(10, 5)）',
    '{name}() takes no length': '{name}()に期間は指定できません',
    'line {line}: {name}() takes no length': '{line}行目：{name}()に期間は指定できません',
    '{name}() needs the whole bar, not one price': '{name}()には1つの価格ではなく、足全体が必要です',
    'line {line}: {name}() needs the whole bar, not one price':
      '{line}行目：{name}()には1つの価格ではなく、足全体が必要です',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}()には数値が2つ必要です（例：bar.closeと平均）',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      '{line}行目：{name}()には数値が2つ必要です（例：bar.closeと平均）',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}()の最初の引数はtrueかfalseです（例：bar.close > bar.open）',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      '{line}行目：{name}()の最初の引数はtrueかfalseです（例：bar.close > bar.open）',
    "{name}() needs history: 'all' in the script": "{name}()を使うには、スクリプトにhistory: 'all'が必要です",
    "line {line}: {name}() needs history: 'all' in the script":
      "{line}行目：{name}()を使うには、スクリプトにhistory: 'all'が必要です",
    '{name}() has to be called exactly once for every bar': '{name}()は足ごとに必ず1回だけ呼び出してください',
    'line {line}: {name}() has to be called exactly once for every bar':
      '{line}行目：{name}()は足ごとに必ず1回だけ呼び出してください',
    '{name}() has to be made in "start"': '{name}()は"start"の中で作成してください',
    'line {line}: {name}() has to be made in "start"': '{line}行目：{name}()は"start"の中で作成してください',
    '"start" has to return a function': '"start"は関数を返す必要があります',
    'line {line}: "start" has to return a function': '{line}行目："start"は関数を返す必要があります',
    'export default script({ … }) is missing': 'export default script({ … })がありません',
    'line {line}: export default script({ … }) is missing': '{line}行目：export default script({ … })がありません',
    'a script cannot import anything else': 'スクリプトでは他のものをimportできません',
    'line {line}: a script cannot import anything else': '{line}行目：スクリプトでは他のものをimportできません',
    'gives other values each time': '実行のたびに異なる値を返します',
    'line {line}: gives other values each time': '{line}行目：実行のたびに異なる値を返します',
    'From {author}': '提供元：{author}',
    'it cannot be read': '読み取れません',
    'has an error': 'エラーあり',
    'needs a newer version of this page': 'このページの新しいバージョンが必要です',
    'has a hidden sign, so something else could run than what is shown':
      '見えない文字が含まれているため、表示とは異なる内容が実行される可能性があります',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      '{line}行目：見えない文字が含まれているため、表示とは異なる内容が実行される可能性があります',
    'a comment begins here, write a space after "<"':
      'ここからコメントとして扱われます。"<"の後にスペースを入れてください',
    'line {line}: a comment begins here, write a space after "<"':
      '{line}行目：ここからコメントとして扱われます。"<"の後にスペースを入れてください',
    'becomes a program of more than {size}': '生成されるプログラムが{size}を超えています',
    'line {line}: becomes a program of more than {size}': '{line}行目：生成されるプログラムが{size}を超えています',
    'its settings are not those of its text, save it again': '設定がテキストの内容と一致しません。保存し直してください',
    'line {line}: {problem}': '{line}行目：{problem}',
    'stopped, too slow': '停止しました（処理が遅すぎます）',
    'cannot be read, look for a name that is declared twice or a bracket':
      '読み取れません。名前の二重宣言や括弧を確認してください',
    'stopped by your broker': 'ブローカーにより停止されました',
    '{script} was running when the page closed. Start it again?':
      'ページが閉じられたとき、{script}は実行中でした。もう一度開始しますか？',
    'scripts are not available': 'スクリプトは利用できません',
    script: 'スクリプト',
    'script by {author}': 'スクリプト、作成者：{author}',
    'no longer in your scripts': 'マイスクリプトにはもうありません',
  } satisfies Record<ScriptText, string>),
});
