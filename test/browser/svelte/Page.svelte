<!-- One chart, in an element that gets its look from the props of the page. -->
<script lang="ts">
  import { setContext } from 'svelte';
  import type { ModuleEntry } from '../../../src/module-types.ts';
  import { chartAttachment, chartContent } from '../../../src/svelte.ts';
  import type { PageProps } from '../wrapper-page.ts';
  import News from './News.svelte';

  let { first, seen, hasNews }: { first: PageProps; seen: { parent: number; component: number }; hasNews: boolean } =
    $props();
  // svelte-ignore state_referenced_locally
  let given = $state.raw(first);
  let isShown = $state(true);
  let name = $state('Ann');
  setContext('user', {
    get name() {
      return name;
    },
  });
  window.rename = (next) => void (name = next);

  const content = chartContent(News);
  const { customDialog, customPanel } = window.harness;
  // svelte-ignore state_referenced_locally
  const news: ModuleEntry[] = hasNews
    ? [
        customPanel({ name: 'news', title: 'News', content }),
        customDialog({ name: 'deposit', title: 'Deposit', content }),
      ]
    : [];

  let asked: PageProps | undefined;
  export const { attach, chart } = chartAttachment<ModuleEntry>(() => {
    // Svelte asks twice for a new element. svelte.spec.ts has the number.
    if (asked !== given) {
      seen.component++;
    }
    asked = given;
    const { className: _, style: __, ...options } = given;
    return hasNews ? { ...options, modules: [...options.modules!, ...news] } : options;
  });
  export const set = (next: PageProps) => void (given = next);
  export const show = (next: boolean) => void (isShown = next);
  const styleOf = ({ style = {} }: PageProps) => {
    seen.parent++;
    return Object.entries(style)
      .map(([name, value]) => `${name}: ${value}`)
      .join('; ');
  };
</script>

{#if isShown}
  <div class={given.className} style={styleOf(given)} {@attach attach}></div>
{/if}
