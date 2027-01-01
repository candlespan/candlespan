// The types of a package as one text: what each entry point exports, and what those types are made of. It follows the imports between the
// built files, so how the build cuts them into files does not show. Without comments, or with those of what is exported.
import { posix } from 'node:path';
import { parseSync } from 'vite';

/** Any node of the syntax tree. */
interface Node {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [field: string]: unknown;
}
interface Place {
  readonly file: string;
  readonly name: string;
}
/** One built file. */
interface Module {
  readonly text: string;
  readonly comments: readonly { readonly start: number; readonly end: number }[];
  /** The statements of a name: a function can have several. */
  readonly declared: ReadonlyMap<string, readonly Node[]>;
  readonly imported: ReadonlyMap<string, Place>;
  readonly exported: ReadonlyMap<string, Place>;
  readonly stars: readonly string[];
}

export interface ApiEntry {
  /** What a page imports. */
  readonly name: string;
  /** Its declarations, from the root of the repository. */
  readonly file: string;
}

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && 'type' in value;
const nameOf = (node: unknown) => (node as { name: string }).name;

function parse(file: string, text: string): Module {
  const { program, comments, errors } = parseSync(file, text, { lang: 'dts', astType: 'ts' });
  if (errors.length) {
    throw new Error(`${file}: ${errors[0]!.message}`);
  }
  const [declared, imported, exported] = [
    new Map<string, Node[]>(),
    new Map<string, Place>(),
    new Map<string, Place>(),
  ];
  const stars: string[] = [];
  const targetOf = (source: unknown) => {
    const { value } = source as { value: string };
    const path = value.startsWith('.')
      ? posix.join(posix.dirname(file), value)
      : value.replace(/^@candlespan\/core\//, 'dist/');
    return path === value ? value : path.replace(/\.js$/, '.d.ts');
  };
  const declare = (node: Node, isExported: boolean) => {
    const ids = node.type === 'VariableDeclaration' ? (node.declarations as Node[]).map(({ id }) => id) : [node.id];
    for (const name of ids.map(nameOf)) {
      declared.set(name, [...(declared.get(name) ?? []), node]);
      if (isExported) {
        exported.set(name, { file, name });
      }
    }
  };
  const body = program.body as unknown as readonly Node[];
  const isModule = body.some(({ type }) => /^(Import|Export)/.test(type));
  for (const node of body) {
    const specifiers = (node.specifiers ?? []) as Node[];
    if (node.type === 'ImportDeclaration') {
      for (const each of specifiers) {
        imported.set(nameOf(each.local), {
          file: targetOf(node.source),
          name: each.imported ? nameOf(each.imported) : '*',
        });
      }
    } else if (node.type === 'ExportAllDeclaration') {
      stars.push(targetOf(node.source));
    } else if (node.type === 'ExportNamedDeclaration' && isNode(node.declaration)) {
      declare(node.declaration, true);
    } else if (node.type === 'ExportNamedDeclaration') {
      for (const each of specifiers) {
        exported.set(nameOf(each.exported), {
          file: node.source ? targetOf(node.source) : file,
          name: nameOf(each.local),
        });
      }
    }
    // A file without imports and exports declares what is there everywhere.
    else {
      declare(node, !isModule);
    }
  }
  return { text, comments, declared, imported, exported, stars };
}

/** The names in a declaration that can be those of others: no fields, no parameters. */
function namesIn(statement: Node): Node[] {
  const [found, own] = [[] as Node[], new Set<string>()];
  const visit = (node: Node, field: string, parent: Node | null) => {
    if (
      parent &&
      ((parent.type === 'TSTypeParameter' && field === 'name') || (parent.type === 'TSMappedType' && field === 'key'))
    ) {
      own.add(nameOf(node));
    }
    const isField =
      (field === 'key' && !parent!.computed) ||
      (field === 'property' && !parent!.computed) ||
      field === 'right' ||
      field === 'label' ||
      field === 'qualifier';
    const isParameter =
      field === 'params' ||
      field === 'parameters' ||
      field === 'parameterName' ||
      field === 'argument' ||
      field === 'left';
    if (node.type === 'Identifier' && !isField && !(isParameter && parent!.type !== 'TSQualifiedName')) {
      found.push(node);
    }
    for (const [name, value] of Object.entries(node)) {
      for (const each of [value].flat()) {
        if (isNode(each)) {
          visit(each, name, node);
        }
      }
    }
  };
  visit(statement, '', null);
  return found.filter((node) => !own.has(nameOf(node)));
}

/** `core` are the entry points of the core, which a report of another package only names. `read` gives a built file. */
export function apiReport(
  title: string,
  entries: readonly ApiEntry[],
  core: readonly ApiEntry[],
  read: (file: string) => string,
  hasComments = false,
): string {
  const modules = new Map<string, Module>();
  const moduleOf = (file: string) => modules.get(file) ?? modules.set(file, parse(file, read(file))).get(file)!;
  /** Where it is declared, as one text. null: in a package of somebody else, or in the language. */
  const find = ({ file, name }: Place, isOutside: boolean): string | null => {
    if (!file.endsWith('.d.ts')) {
      return null;
    }
    const { declared, imported, exported, stars } = moduleOf(file);
    const next = (isOutside ? exported : imported).get(name);
    if (next) {
      return find(next, next.file !== file);
    }
    if (isOutside) {
      return stars.map((star) => find({ file: star, name }, true)).find(Boolean) ?? null;
    }
    return declared.has(name) ? `${file}#${name}` : null;
  };
  const exportsOf = (file: string): string[] => {
    const { exported, stars } = moduleOf(file);
    return [...new Set([...exported.keys(), ...stars.flatMap(exportsOf)])].sort();
  };

  const inCore = new Map<string, { entry: string; name: string }>();
  if (core !== entries) {
    for (const { name: entry, file } of core) {
      for (const name of exportsOf(file)) {
        const key = find({ file, name }, true);
        if (key && !inCore.has(key)) {
          inCore.set(key, { entry, name });
        }
      }
    }
  }
  const names = new Map<string, string>([...inCore].map(([key, { name }]) => [key, name]));
  for (const { file } of entries) {
    for (const name of exportsOf(file)) {
      const key = find({ file, name }, true);
      if (key && !names.has(key)) {
        names.set(key, name);
      }
    }
  }
  const taken = new Set(names.values());
  /** The build adds a number to a name that two files have. Here it gets one only when both are in this report. */
  const nameFor = (key: string): string => {
    const known = names.get(key);
    if (known) {
      return known;
    }
    const plain = key.slice(key.indexOf('#') + 1).replace(/\$\d+$/, '');
    let name = plain;
    for (let i = 2; taken.has(name); i++) {
      name = `${plain}_${i}`;
    }
    taken.add(name);
    names.set(key, name);
    return name;
  };

  /** And the entry point that has it. */
  const shown = new Map<string, string>();
  /** A declaration, and the ones that it needs. */
  const show = (key: string, entry: string, isExported: boolean): { text: string; needs: string[] } => {
    shown.set(key, entry);
    const at = key.indexOf('#');
    const file = key.slice(0, at);
    const { text, comments, declared } = moduleOf(file);
    const needs: string[] = [];
    const texts = declared.get(key.slice(at + 1))!.map((node) => {
      // Nobody can use the private fields of a class, and those with this letter are for the compiler of Angular.
      const isHidden = ({ accessibility, key }: Node) =>
        accessibility === 'private' || (isNode(key) && key.type === 'Identifier' && nameOf(key).startsWith('ɵ'));
      const members = node.type === 'ClassDeclaration' ? (node.body as { body: Node[] }).body.filter(isHidden) : [];
      const isIn = (
        each: { readonly start: number },
        { start, end }: { readonly start: number; readonly end: number },
      ) => each.start >= start && each.start < end;
      const isShown = (each: { readonly start: number }) =>
        isIn(each, node) && !members.some((member) => isIn(each, member));
      const isBefore = ({ end }: { readonly end: number }, start: number) =>
        end <= start && /^\s*((export|declare) )*$/.test(text.slice(end, start));
      // The build has comments of its own, which have one star.
      const kept =
        hasComments && isExported
          ? comments.filter(
              ({ start, end }) =>
                text.startsWith('/**', start) && !members.some((member) => isBefore({ end }, member.start)),
            )
          : [];
      const lead = kept.find((comment) => isBefore(comment, node.start));
      const changes = [...members, ...comments.filter((comment) => isShown(comment) && !kept.includes(comment))].map(
        ({ start, end }) => ({ start, end, by: '' }),
      );
      for (const each of namesIn(node).filter(isShown)) {
        const needed = find({ file, name: nameOf(each) }, false);
        if (!needed) {
          continue;
        }
        needs.push(needed);
        changes.push({ start: each.start, end: each.start + nameOf(each).length, by: nameFor(needed) });
      }
      let [result, from] = ['', node.start];
      for (const { start, end, by } of changes.sort((a, b) => a.start - b.start)) {
        [result, from] = [result + text.slice(from, start) + by, end];
      }
      const lines = (result + text.slice(from, node.end))
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => line.trimEnd());
      return (
        (lead ? `${text.slice(lead.start, lead.end)}\n` : '') +
        (isExported ? 'export ' : '') +
        lines.join('\n').replace(/^declare /, '')
      );
    });
    return { text: withoutTexts(texts.join('\n')), needs };
  };

  /** What these exports add to the report. */
  const sectionOf = ({ file, name: entry }: ApiEntry, exports: readonly string[]): string[] => {
    const [lines, waiting] = [[] as string[], [] as string[]];
    for (const name of exports) {
      const key = find({ file, name }, true);
      const there = key ? inCore.get(key) : undefined;
      if (!key) {
        lines.push(`export { ${name} } // of another package`);
      } else if (there) {
        lines.push(`export { ${there.name === name ? name : `${there.name} as ${name}`} } from '${there.entry}'`);
      } else if (shown.has(key)) {
        lines.push(
          `export { ${names.get(key) === name ? name : `${names.get(key)} as ${name}`} }${shown.get(key) === entry ? ' // see above' : ` from '${shown.get(key)}'`}`,
        );
      } else {
        const { text, needs } = show(key, entry, true);
        lines.push(text);
        waiting.push(...needs);
      }
    }
    const isExportHere = new Set(
      entries.flatMap((each) => exportsOf(each.file).map((name) => find({ file: each.file, name }, true))),
    );
    const inner: string[] = [];
    for (const key of waiting) {
      if (shown.has(key) || inCore.has(key) || isExportHere.has(key)) {
        continue;
      }
      const { text, needs } = show(key, entry, false);
      inner.push(text);
      waiting.push(...needs);
    }
    if (inner.length) {
      lines.push(`// Not exported by ${entry}, but part of the types above:`, ...inner.sort());
    }
    return lines;
  };

  const sections = entries.map((entry) => sectionOf(entry, exportsOf(entry.file)));
  return `# ${title}\n\n${entries.map(({ name }, i) => `## ${name}\n\n\`\`\`ts\n${sections[i]!.join('\n')}\n\`\`\`\n`).join('\n')}`;
}

/** A table of a language has hundreds of texts, and test/unit/i18n-sources.test.ts knows which. */
const withoutTexts = (text: string) =>
  text.replace(/^( *)texts: Readonly<\{\n[^]*?\n\1\}>;$/gm, '$1texts: Readonly<{ /* all texts */ }>;');
