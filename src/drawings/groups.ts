import type { AnyTool } from './tools/define.ts';

export interface ToolGroup {
  /** English. Null: one tool that stands alone. */
  readonly name: string | null;
  readonly tools: readonly AnyTool[];
}

/** Each group where its first tool stands, with its tools in their order. */
export function groupsOf(tools: readonly AnyTool[]): readonly ToolGroup[] {
  return tools.flatMap((tool, i): readonly ToolGroup[] => {
    const { group } = tool;
    const all = group === undefined ? [tool] : tools.filter((each) => each.group === group);
    if (all.length === 1) {
      return [{ name: null, tools: all }];
    }
    return tools.findIndex((each) => each.group === group) === i ? [{ name: group!, tools: all }] : [];
  });
}
