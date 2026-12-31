import type { LinkOwner } from '../link-rules.ts';

/**
 * What modules want of one thing of a chart. The last call counts. When a module leaves, its own wish goes, and if that was the last
 * one, the one before it counts again, or `none`.
 */
export function wishes<Wish extends readonly unknown[]>(apply: (...wish: Wish) => void, ...none: NoInfer<Wish>) {
  const all = new Map<LinkOwner, Wish>(); // the last one at the end
  const last = () => [...all].at(-1);
  return (module: LinkOwner, ...wish: Wish): void => {
    if (module.left) {
      return;
    }
    const isFirst = !all.delete(module);
    all.set(module, wish);
    if (isFirst) {
      module.unwatch.push(() => {
        const counted = last()?.[0] === module;
        all.delete(module);
        if (counted) {
          apply(...(last()?.[1] ?? none));
        }
      });
    }
    apply(...wish);
  };
}
