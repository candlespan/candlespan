export interface Order {
  /** Where the server listens, with a / at its end. */
  readonly base: string;
  /** A file of the server that the page came from. */
  readonly page: string;
  readonly udp: number;
}
export type Results = Record<string, string>;

/** Runs all at once. Of each: what came of it, or 'threw …'. */
export async function runTries(tries: Readonly<Record<string, () => unknown>>): Promise<Results> {
  const results: Results = {};
  const late = () => new Promise<string>((resolve) => void setTimeout(resolve, 1800, 'no answer'));
  const attempt = async (run: () => unknown) => {
    try {
      return String(await run()).slice(0, 40);
    } catch (error) {
      return `threw ${(error as Partial<Error> | undefined)?.name ?? String(error)}`;
    }
  };
  await Promise.all(
    Object.entries(tries).map(async ([name, run]) => void (results[name] = await Promise.race([late(), attempt(run)]))),
  );
  return results;
}
