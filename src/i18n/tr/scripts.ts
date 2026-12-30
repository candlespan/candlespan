import type { Language } from '../../types.ts';
import type { ScriptText } from '../pl/scripts.ts';

export type { Language } from '../../types.ts';

/** What only the scripts say, in Turkish. A page puts it over the texts of the chart. */
export const tr: Language = Object.freeze({
  locale: 'tr',
  texts: Object.freeze({
    'My scripts': 'Betiklerim',
    'not in this browser, perhaps on another device': 'bu tarayıcıda yok, belki başka bir cihazdadır',
    Examples: 'Örnekler',
    Restore: 'Geri yükle',
    'Back to the script': 'Betiğe dön',
    'There is no earlier version yet': 'Henüz önceki bir sürüm yok',
    'larger than {size}': '{size} boyutundan büyük',
    'The editor could not be loaded': 'Düzenleyici yüklenemedi',
    'Script editor': 'Betik düzenleyici',
    'Add to chart': 'Grafiğe ekle',
    'Press Add to chart to see it': 'Görmek için “Grafiğe ekle” düğmesine basın',
    'Version {version}': 'Sürüm {version}',
    'not saved': 'kaydedilmedi',
    Checking: 'Kontrol ediliyor',
    'Saved. The chart shows this version': 'Kaydedildi. Grafik bu sürümü gösteriyor',
    'Your text is saved. The chart still shows version {version}':
      'Metniniz kaydedildi. Grafik hâlâ {version} numaralı sürümü gösteriyor',
    'Your text is saved. It is not on the chart yet, because of this':
      'Metniniz kaydedildi. Şu nedenle henüz grafikte değil',
    'The chart has no prices yet to try it with': 'Grafikte henüz bunu deneyecek fiyat yok',
    '{script} was saved somewhere else': '{script} başka bir yerde kaydedildi',
    'This script was deleted somewhere else': 'Bu betik başka bir yerde silindi',
    'Open that one': 'Diğer sürümü aç',
    'The other version is open': 'Diğer sürüm açık',
    'Your own copy. The script of {author} stays as it is':
      'Kendi kopyanız. {author} tarafından yazılan betik olduğu gibi kalır',
    'Keep mine as a copy': 'Benimkini kopya olarak sakla',
    'Tab indents. Escape, then Tab leaves the text': 'Tab girinti yapar. Escape, ardından Tab ile metinden çıkılır',
    'There are no scripts in this file': 'Bu dosyada betik yok',
    'more than {count} scripts': '{count} betikten fazla',
    Import: 'İçe aktar',
    'Stop the import': 'İçe aktarmayı durdur',
    'Import ({count})': 'İçe aktar ({count})',
    Export: 'Dışa aktar',
    'Export all': 'Tümünü dışa aktar',
    'already there': 'zaten var',
    'A script from another person runs in a sandbox. It sees the prices of the chart and the settings that you give it, and nothing of your account':
      'Başka birinin betiği korumalı bir alanda (sandbox) çalışır. Grafiğin fiyatlarını ve ona verdiğiniz ayarları görür, hesabınızla ilgili hiçbir şeyi görmez',
    'Not deleted, because they were changed since: {count}': 'Sonradan değiştirildikleri için silinmeyenler: {count}',
    'and {count} more': 've {count} tane daha',
    'Not imported: {problem}': 'İçe aktarılmadı: {problem}',
    'Imported: {count}': 'İçe aktarılan: {count}',
    'Imported: {count} of {all}': 'İçe aktarılan: {count} / {all}',
    'Imported: {count}, with an error: {failed}': 'İçe aktarılan: {count}, hatalı: {failed}',
    'This script': 'Bu betik',
    'Change its name in the text': 'Adını metinde değiştir',
    'This name does not work': 'Bu ad kullanılamaz',
    'Not deleted. {problem}': 'Silinmedi. {problem}',
    '{script} deleted': '{script} silindi',
    'This text is only on this page until you save it': 'Kaydedene kadar bu metin yalnızca bu sayfadadır',
    Functions: 'Fonksiyonlar',
    'What a bar has': 'Bir mumda neler var',
    'Copy for an AI': 'Yapay zekâ için kopyala',
    'Copied. Paste it into your AI and write what you want':
      'Kopyalandı. Yapay zekânıza yapıştırın ve ne istediğinizi yazın',
    'Nothing can be copied here, so it is a file now':
      'Burada kopyalama yapılamıyor, bu yüzden dosya olarak kaydedildi',
    'Your scripts are only in this browser': 'Betikleriniz yalnızca bu tarayıcıda',
    'The browser can delete them: when its data is cleared, and Safari also when you have not clicked or typed here for 7 days. Export what you want to keep':
      'Tarayıcı bunları silebilir: verileri temizlendiğinde, Safari ise burada 7 gün boyunca hiçbir şeye tıklamaz ve hiçbir şey yazmazsanız da. Saklamak istediklerinizi dışa aktarın',
    'Your scripts could not be loaded. Nothing was deleted': 'Betikleriniz yüklenemedi. Hiçbir şey silinmedi',
    'only in this browser yet': 'şimdilik yalnızca bu tarayıcıda',
    'Only in this browser yet: {count}': 'Şimdilik yalnızca bu tarayıcıda: {count}',
    'Go back to version {version}': '{version} numaralı sürüme dön',
    'On this chart {input} stays at {value}': 'Bu grafikte {input} aynı kalıyor: {value}',
    'Exported: {count}': 'Dışa aktarılan: {count}',
    '{name}() needs a number, for example bar.close': '{name}() için bir sayı gerekir, örneğin bar.close',
    'line {line}: {name}() needs a number, for example bar.close':
      'satır {line}: {name}() için bir sayı gerekir, örneğin bar.close',
    '{name}() needs a whole number from 1 on as its length':
      '{name}() için uzunluk 1 veya daha büyük bir tam sayı olmalı',
    'line {line}: {name}() needs a whole number from 1 on as its length':
      'satır {line}: {name}() için uzunluk 1 veya daha büyük bir tam sayı olmalı',
    '{name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      '{name}() için 1 veya daha büyük iki tam sayı gerekir, örneğin {name}(10, 5)',
    'line {line}: {name}() needs two whole numbers from 1 on, for example {name}(10, 5)':
      'satır {line}: {name}() için 1 veya daha büyük iki tam sayı gerekir, örneğin {name}(10, 5)',
    '{name}() takes no length': '{name}() uzunluk almaz',
    'line {line}: {name}() takes no length': 'satır {line}: {name}() uzunluk almaz',
    '{name}() needs the whole bar, not one price': '{name}() için tek bir fiyat değil, mumun tamamı gerekir',
    'line {line}: {name}() needs the whole bar, not one price':
      'satır {line}: {name}() için tek bir fiyat değil, mumun tamamı gerekir',
    '{name}() needs two numbers, for example bar.close and an average':
      '{name}() için iki sayı gerekir, örneğin bar.close ve bir ortalama',
    'line {line}: {name}() needs two numbers, for example bar.close and an average':
      'satır {line}: {name}() için iki sayı gerekir, örneğin bar.close ve bir ortalama',
    '{name}() needs true or false first, for example bar.close > bar.open':
      '{name}() için önce true veya false gerekir, örneğin bar.close > bar.open',
    'line {line}: {name}() needs true or false first, for example bar.close > bar.open':
      'satır {line}: {name}() için önce true veya false gerekir, örneğin bar.close > bar.open',
    "{name}() needs history: 'all' in the script": "{name}() için betikte history: 'all' gerekir",
    "line {line}: {name}() needs history: 'all' in the script":
      "satır {line}: {name}() için betikte history: 'all' gerekir",
    '{name}() has to be called exactly once for every bar': '{name}() her mum için tam olarak bir kez çağrılmalı',
    'line {line}: {name}() has to be called exactly once for every bar':
      'satır {line}: {name}() her mum için tam olarak bir kez çağrılmalı',
    '{name}() has to be made in "start"': '{name}() "start" içinde oluşturulmalı',
    'line {line}: {name}() has to be made in "start"': 'satır {line}: {name}() "start" içinde oluşturulmalı',
    '"start" has to return a function': '"start" bir fonksiyon döndürmeli',
    'line {line}: "start" has to return a function': 'satır {line}: "start" bir fonksiyon döndürmeli',
    'export default script({ … }) is missing': 'export default script({ … }) eksik',
    'line {line}: export default script({ … }) is missing': 'satır {line}: export default script({ … }) eksik',
    'a script cannot import anything else': 'bir betik başka hiçbir şeyi içe aktaramaz',
    'line {line}: a script cannot import anything else': 'satır {line}: bir betik başka hiçbir şeyi içe aktaramaz',
    'gives other values each time': 'her seferinde farklı değerler veriyor',
    'line {line}: gives other values each time': 'satır {line}: her seferinde farklı değerler veriyor',
    'From {author}': 'Yazarı: {author}',
    'it cannot be read': 'okunamıyor',
    'has an error': 'hata var',
    'needs a newer version of this page': 'bu sayfanın daha yeni bir sürümü gerekiyor',
    'has a hidden sign, so something else could run than what is shown':
      'gizli bir karakter içeriyor, bu yüzden görünenden başka bir şey çalışabilir',
    'line {line}: has a hidden sign, so something else could run than what is shown':
      'satır {line}: gizli bir karakter içeriyor, bu yüzden görünenden başka bir şey çalışabilir',
    'a comment begins here, write a space after "<"': 'burada bir yorum başlıyor, "<" işaretinden sonra boşluk bırakın',
    'line {line}: a comment begins here, write a space after "<"':
      'satır {line}: burada bir yorum başlıyor, "<" işaretinden sonra boşluk bırakın',
    'becomes a program of more than {size}': 'oluşan program {size} boyutundan büyük',
    'line {line}: becomes a program of more than {size}': 'satır {line}: oluşan program {size} boyutundan büyük',
    'its settings are not those of its text, save it again':
      'ayarları metnindeki ayarlarla aynı değil, yeniden kaydedin',
    'line {line}: {problem}': 'satır {line}: {problem}',
    'stopped, too slow': 'durduruldu, çok yavaş',
    'cannot be read, look for a name that is declared twice or a bracket':
      'okunamıyor, iki kez tanımlanmış bir ad veya bir parantez hatası arayın',
    'stopped by your broker': 'aracı kurumunuz tarafından durduruldu',
    '{script} was running when the page closed. Start it again?':
      'Sayfa kapandığında {script} çalışıyordu. Yeniden başlatılsın mı?',
    'scripts are not available': 'betikler kullanılamıyor',
    script: 'betik',
    'script by {author}': 'betik, yazarı: {author}',
    'no longer in your scripts': 'artık betikleriniz arasında değil',
  } satisfies Record<ScriptText, string>),
});
