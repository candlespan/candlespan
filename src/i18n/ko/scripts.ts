import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Korean. A page puts it over the texts of the chart. */
export const ko: Language = Object.freeze({
  locale: 'ko',
  texts: Object.freeze({
    'My scripts': '내 스크립트',
    'not in this browser, perhaps on another device': '이 브라우저에 없음, 다른 기기에 있을 수 있음',
    Examples: '예제',
    Restore: '복원',
    'Back to the script': '스크립트로 돌아가기',
    'There is no earlier version yet': '아직 이전 버전이 없습니다',
    'larger than {size}': '{size} 초과',
    'The editor could not be loaded': '편집기를 불러오지 못했습니다',
    'Script editor': '스크립트 편집기',
    'Add to chart': '차트에 추가',
    'Press Add to chart to see it': "보려면 '차트에 추가'를 누르세요",
    'Version {version}': '버전 {version}',
    'not saved': '저장 안 됨',
    Checking: '확인 중',
    'Saved. The chart shows this version': '저장되었습니다. 차트에 이 버전이 표시됩니다',
    'Your text is saved. The chart still shows version {version}':
      '텍스트는 저장되었습니다. 차트에는 아직 버전 {version} 표시 중',
    'Your text is saved. It is not on the chart yet, because of this':
      '텍스트는 저장되었습니다. 다음 이유로 아직 차트에 없습니다',
    'The chart has no prices yet to try it with': '차트에 아직 시험해 볼 가격이 없습니다',
    '{script} was saved somewhere else': '다른 곳에서 저장됨: {script}',
    'This script was deleted somewhere else': '이 스크립트는 다른 곳에서 삭제되었습니다',
    'Open that one': '그 버전 열기',
    'The other version is open': '다른 버전이 열렸습니다',
    'Your own copy. The script of {author} stays as it is': '내 사본입니다. {author}의 스크립트는 그대로 유지됩니다',
    'Keep mine as a copy': '내 것을 사본으로 보관',
    'Tab indents. Escape, then Tab leaves the text':
      'Tab은 들여쓰기입니다. Escape를 누른 다음 Tab을 누르면 텍스트에서 나갑니다',
    'There are no scripts in this file': '이 파일에는 스크립트가 없습니다',
    'more than {count} scripts': '스크립트 {count}개 초과',
    Import: '가져오기',
    'Stop the import': '가져오기 중지',
    'Import ({count})': '가져오기 ({count})',
    Export: '내보내기',
    'Export all': '모두 내보내기',
    'already there': '이미 있음',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      '다른 사람의 스크립트는 샌드박스에서 실행됩니다. 차트의 가격과 직접 지정한 설정은 볼 수 있지만, 계정 정보는 전혀 볼 수 없습니다',
    'Not deleted, because they were changed since: {count}': '그 후 변경되어 삭제하지 않음: {count}개',
    'and {count} more': '외 {count}개',
    'Not imported: {problem}': '가져오지 않음: {problem}',
    'Imported: {count}': '가져옴: {count}개',
    'Imported: {count} of {all}': '가져옴: {all}개 중 {count}개',
    'Imported: {count}, with an error: {failed}': '가져옴: {count}개, 오류 있음: {failed}개',
    'This script': '이 스크립트',
    'Change its name in the text': '텍스트에서 이름을 바꾸세요',
    'This name does not work': '사용할 수 없는 이름입니다',
    'Not deleted. {problem}': '삭제되지 않았습니다. {problem}',
    '{script} deleted': '{script} 삭제됨',
    'This text is only on this page until you save it': '이 텍스트는 저장하기 전까지 이 페이지에만 있습니다',
    Functions: '함수',
    'What a bar has': '봉에 있는 값',
    'Copy for an AI': 'AI용으로 복사',
    'Copied. Paste it into your AI and write what you want':
      '복사되었습니다. 사용하는 AI에 붙여넣고 원하는 내용을 쓰세요',
    'Nothing can be copied here, so it is a file now': '여기서는 복사할 수 없어 파일로 저장했습니다',
    'Your scripts are only in this browser': '스크립트가 이 브라우저에만 있습니다',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      '브라우저가 스크립트를 삭제할 수 있습니다. 브라우저 데이터를 지울 때 삭제되며, Safari에서는 7일 동안 여기서 클릭하거나 입력하지 않아도 삭제될 수 있습니다. 보관하려는 스크립트는 내보내세요',
    'Your scripts could not be loaded. Nothing was deleted': '스크립트를 불러오지 못했습니다. 삭제된 것은 없습니다',
    'only in this browser yet': '아직 이 브라우저에만 있음',
    'Only in this browser yet: {count}': '아직 이 브라우저에만 있음: {count}개',
    'Go back to version {version}': '이 버전으로 되돌리기: {version}',
    'On this chart {input} stays at {value}': '이 차트에서는 기존 값 유지, {input}: {value}',
    'Exported: {count}': '내보냄: {count}개',
    '{name}() needs a number, for example bar.close': '{name}()에는 숫자가 필요합니다. 예: bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      '{line}행: {name}()에는 숫자가 필요합니다. 예: bar.close',
    '{name}() needs a whole number from 1 on as its length': '{name}()의 기간은 1 이상의 정수여야 합니다',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      '{line}행: {name}()의 기간은 1 이상의 정수여야 합니다',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}()에는 1 이상의 정수 두 개가 필요합니다. 예: {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{line}행: {name}()에는 1 이상의 정수 두 개가 필요합니다. 예: {name}(10, 5)',
    '{name}() takes no length': '{name}()에는 기간을 넣을 수 없습니다',
    'line {line}: {name}() takes no length': '{line}행: {name}()에는 기간을 넣을 수 없습니다',
    '{name}() needs the whole bar, not one price': '{name}()에는 가격 하나가 아니라 봉 전체가 필요합니다',
    'line {line}: {name}() needs the whole bar, not one price':
      '{line}행: {name}()에는 가격 하나가 아니라 봉 전체가 필요합니다',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}()에는 숫자 두 개가 필요합니다. 예: bar.close와 이동평균',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      '{line}행: {name}()에는 숫자 두 개가 필요합니다. 예: bar.close와 이동평균',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}()의 첫 값은 true 또는 false여야 합니다. 예: bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      '{line}행: {name}()의 첫 값은 true 또는 false여야 합니다. 예: bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}()에는 스크립트에 history: 'all' 설정이 필요합니다",
    "line {line}: {name}() needs history: 'all' in the script":
      "{line}행: {name}()에는 스크립트에 history: 'all' 설정이 필요합니다",
    '{name}() has to be called exactly once for every bar': '{name}() 호출은 봉마다 정확히 한 번이어야 합니다',
    'line {line}: {name}() has to be called exactly once for every bar':
      '{line}행: {name}() 호출은 봉마다 정확히 한 번이어야 합니다',
    '{name}() has to be made in "start"': '{name}() 생성은 "start" 안에서 해야 합니다',
    'line {line}: {name}() has to be made in "start"': '{line}행: {name}() 생성은 "start" 안에서 해야 합니다',
    '"start" has to return a function': '"start"는 함수를 반환해야 합니다',
    'line {line}: "start" has to return a function': '{line}행: "start"는 함수를 반환해야 합니다',
    'export default script({ … }) is missing': 'export default script({ … }) 부분이 없습니다',
    'line {line}: export default script({ … }) is missing': '{line}행: export default script({ … }) 부분이 없습니다',
    'a script cannot import anything else': '스크립트는 다른 것을 import할 수 없습니다',
    'line {line}: a script cannot import anything else': '{line}행: 스크립트는 다른 것을 import할 수 없습니다',
    'gives other values each time': '실행할 때마다 다른 값이 나옵니다',
    'line {line}: gives other values each time': '{line}행: 실행할 때마다 다른 값이 나옵니다',
    'From {author}': '작성자: {author}',
    'it cannot be read': '읽을 수 없습니다',
    'has an error': '오류가 있습니다',
    'needs a newer version of this page': '이 페이지의 최신 버전이 필요합니다',
    'has a hidden sign, so something else could run than what is shown':
      '숨겨진 문자가 있어 보이는 것과 다른 내용이 실행될 수 있습니다',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      '{line}행: 숨겨진 문자가 있어 보이는 것과 다른 내용이 실행될 수 있습니다',
    'a comment begins here, write a space after "<"': '여기서 주석이 시작됩니다. "<" 뒤에 공백을 넣으세요',
    'line {line}: a comment begins here, write a space after "<"':
      '{line}행: 여기서 주석이 시작됩니다. "<" 뒤에 공백을 넣으세요',
    'becomes a program of more than {size}': '변환된 프로그램 크기가 {size} 초과입니다',
    'line {line}: becomes a program of more than {size}': '{line}행: 변환된 프로그램 크기가 {size} 초과입니다',
    'its settings are not those of its text, save it again': '설정이 텍스트와 일치하지 않습니다. 다시 저장하세요',
    'line {line}: {problem}': '{line}행: {problem}',
    'stopped, too slow': '너무 느려서 중지됨',
    'cannot be read, look for a name that is declared twice or a bracket':
      '읽을 수 없습니다. 두 번 선언된 이름이나 괄호를 확인하세요',
    'stopped by your broker': '브로커가 중지함',
    '{script} was running when the page closed. Start it again?':
      '페이지가 닫힐 때 실행 중이던 스크립트: {script}. 다시 시작할까요?',
    'scripts are not available': '스크립트를 사용할 수 없습니다',
    script: '스크립트',
    'script by {author}': '스크립트, 작성자: {author}',
    'no longer in your scripts': '내 스크립트에 더 이상 없음',
  } satisfies Record<ScriptText, string>),
});
