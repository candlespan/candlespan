// Which file of src/ may import what, for the architecture tests.
import { importsOf, moduleOf, modules, wrappers, type SourceFile } from './sources.ts';

/** 'react' for a file of `@candlespan/react` and for React itself. */
export const wrapperOf = (path: string) =>
  [...wrappers].find(
    ([name, framework]) => path === `src/${name}.ts` || path.startsWith(`src/${name}/`) || framework.test(path),
  )?.[0];
/** What several of them share, without any framework. */
const isShared = (path: string) => path.startsWith('src/wrappers/');

/** The modules that `docs/modules.md` is about. */
export const isExampleModule = (path: string) => /^examples\/modules\//.test(path);

/** Buttons, fields and popups, for the core and for our modules. */
export const isControls = (path: string) => /^src\/controls\//.test(path);

const isScripts = (path: string) => /^src\/scripts(\.ts$|\/)/.test(path);

/** Neither the core nor a module: only our build puts these parts of the sandbox into one file. architecture-scripts.test.ts judges them. */
export const sandboxPart = (path: string) => /^src\/(script|run|sandbox)\//.exec(path)?.[1];

/**
 * Nothing of the core needs a module, and a module gets by with what a broker's own module can import too, and with the
 * controls. Those know neither the chart nor a module. A wrapper for a framework gets by with what a page can import and with
 * what the wrappers share, and nobody else has that. The example of a module with the types of the package. The TradingView adapter and the built intervals show nothing, but check
 * bars as the loader does, and share how bars are built. What a day, a week and a month are is the same for the chart and for a module.
 * The scripts are a list for the indicators, and know the types of those.
 * `hit-list.ts`, `legend-rows.ts`, `links.ts`, `other-symbols.ts`, `places.ts` and
 * `point-input.ts` are entry points for authors of modules, so ours have them too.
 */
export function forbiddenImports(sources: SourceFile[], names = modules): string[] {
  const allowedInModules =
    /^src\/(bar-snapshot|bars-rules|clock|data\/(built-from|delayed|time-limit)|definition|inside-rules|interval|default-theme|hit-list|json|keyed|known-options|nearly|legend-rows|legend-rows\/undo-row|link-rules|links|menu-rules|new-key|other-rules|other-symbols|ours|page-errors|page-life|place-rules|places|point-input|reason-of|same-bar|settings-api|settings-check|tell-page|text|time-travel|undo|scale\/.+|time\/.+)\.ts$/;
  const allowedInControls = /^src\/(render\/(css-color|rgba)|scale\/price-labels)\.ts$/;
  const allowedInAdapter =
    /^src\/(data\/(bars|built-from|history-source|subscription|symbol|time-limit)|building\/.+)\.ts$/;
  const publicTypes = /^src\/(module-apis|module-types|types)\.ts$/;
  sources = sources.filter(({ path }) => !sandboxPart(path));
  // `forbiddenInStorage` judges the others.
  return sources
    .filter(({ path }) => moduleOf(path, names) !== 'storage')
    .flatMap((file) => {
      const own = moduleOf(file.path, names);
      const allowed = ({ target, typeOnly }: { target: string; typeOnly: boolean }) =>
        wrapperOf(file.path) || isShared(file.path)
          ? (wrapperOf(target) !== undefined && wrapperOf(target) === wrapperOf(file.path)) ||
            isShared(target) ||
            target === 'src/index.ts' ||
            (typeOnly && target === 'src/controls/content.ts')
          : isShared(target)
            ? false
            : isExampleModule(file.path)
              ? isExampleModule(target) ||
                target === '@candlespan/core/legend-rows' ||
                (typeOnly && target === '@candlespan/core')
              : isControls(file.path)
                ? isControls(target) || allowedInControls.test(target) || (typeOnly && publicTypes.test(target))
                : isScripts(file.path)
                  ? isScripts(target) ||
                    allowedInModules.test(target) ||
                    isControls(target) ||
                    (typeOnly && (publicTypes.test(target) || moduleOf(target) === 'indicators'))
                  : own
                    ? moduleOf(target, names) === own ||
                      allowedInModules.test(target) ||
                      (typeOnly && publicTypes.test(target)) ||
                      (own === 'layouts' && target.startsWith('src/keeping/')) ||
                      // Where the work of a trader lies in this browser, so that `removeLocalData` finds all of it.
                      (file.path === 'src/indicators/sets.ts' && target === 'src/storage/indicator-sets.ts') ||
                      (own === 'built-intervals'
                        ? allowedInAdapter.test(target)
                        : own === 'tradingview'
                          ? allowedInAdapter.test(target) || (typeOnly && target === 'src/symbol-search.ts')
                          : isControls(target))
                    : !moduleOf(target, names);
      return importsOf(file)
        .filter((each) => !allowed(each))
        .map(({ target }) => `${file.path} -> ${target}`);
    });
}
