/// <reference types="vite/client" />

import { pieces } from './highlight.ts';
import { ORDER } from './order.ts';

// The page around the examples. The code that it shows is the file that runs, so the two cannot differ.
const files = import.meta.glob<string>(['./*/*.{html,ts}', './made-up-*.ts', './deposit.{ts,css}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The folders. A built site can lack some, see build/gallery.ts. */
const NAMES = ORDER.filter((name) => files[`./${name}/index.html`] !== undefined);

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [nav, tabs] = [document.querySelector('nav')!, document.querySelector('[role=tablist]')!];
const [frame, code, copy] = [element<HTMLIFrameElement>('example'), element('code'), element('copy')];

const examples = NAMES.map((name) => {
  const { title, head } = new DOMParser().parseFromString(files[`./${name}/index.html`]!, 'text/html');
  const own = Object.keys(files).filter((path) => path.startsWith(`./${name}/`));
  // What several examples share lies next to their folders.
  const uses = Object.keys(files).filter(
    (path) => path.lastIndexOf('/') === 1 && own.some((each) => files[each]!.includes(`.${path}`)),
  );
  return {
    name,
    title,
    about: head.querySelector<HTMLMetaElement>('meta[name=description]')!.content,
    // The code first, then the page that it needs.
    paths: [...own.sort((a, b) => Number(a.endsWith('.html')) - Number(b.endsWith('.html'))), ...uses],
  };
});

for (const { name, title } of examples) {
  nav.append(Object.assign(document.createElement('a'), { href: `#${name}`, textContent: title }));
}

function showCode(path: string | undefined): void {
  const parts = path === undefined ? [] : [...pieces(files[path]!, path.endsWith('.html'))];
  code.firstElementChild!.replaceChildren(
    ...parts.map(({ text, kind }) =>
      kind ? Object.assign(document.createElement('span'), { className: kind, textContent: text }) : text,
    ),
  );
}

function select(tab: HTMLButtonElement, path?: string): void {
  for (const each of tabs.children) {
    each.setAttribute('aria-selected', String(each === tab));
    (each as HTMLElement).tabIndex = each === tab ? 0 : -1;
  }
  frame.hidden = path !== undefined;
  code.hidden = copy.hidden = path === undefined;
  code.setAttribute('aria-label', tab.textContent!);
  showCode(path);
  code.scrollTop = 0;
}

function addTab(text: string, path?: string): HTMLButtonElement {
  const tab = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
  tab.setAttribute('role', 'tab');
  tab.addEventListener('click', () => select(tab, path));
  tabs.append(tab);
  return tab;
}

function show(): void {
  const example = examples.find(({ name }) => location.hash === `#${name}`) ?? examples[0]!;
  for (const link of nav.querySelectorAll('a')) {
    link.toggleAttribute('aria-current', link.hash === `#${example.name}`);
  }
  document.title = `${example.title} · Candlespan examples`;
  element('title').textContent = example.title;
  element('about').textContent = example.about;
  element<HTMLAnchorElement>('alone').href = `./${example.name}/index.html`;
  // In place of the old address, so that "Back" leads to the example before.
  frame.contentWindow!.location.replace(new URL(`./${example.name}/index.html`, location.href));
  tabs.replaceChildren();
  select(addTab('Example'));
  for (const path of example.paths) {
    addTab(path.split('/').at(-1)!, path);
  }
}

tabs.addEventListener('keydown', (event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[(event as KeyboardEvent).key];
  if (!step) {
    return;
  }
  const all = [...tabs.children] as HTMLButtonElement[];
  const next = all.at((all.indexOf(document.activeElement as HTMLButtonElement) + step) % all.length)!;
  next.click();
  next.focus();
});
copy.addEventListener('click', async () => {
  await navigator.clipboard.writeText(code.textContent!);
  copy.textContent = 'Copied';
  setTimeout(() => (copy.textContent = 'Copy'), 1500);
});
addEventListener('hashchange', show);
show();
