import { expect, test, vi } from 'vitest';
import { PageReports } from '../../../src/chart/page-reports.ts';

test('one at once, several when the outermost hold is over: the newest of each, the first one first', () => {
  const reports = new PageReports();
  const told: string[] = [];
  const tell = (key: object, text: string) => reports.tell(key, () => void told.push(text));
  const [a, b] = [{}, {}];
  tell(a, 'at once');
  expect(told).toEqual(['at once']);
  reports.hold(() => {
    tell(a, 'old');
    reports.hold(() => tell(b, 'b'));
    tell(a, 'new');
    expect(told).toHaveLength(1);
  });
  expect(told).toEqual(['at once', 'new', 'b']);
});

test('one that throws keeps nobody from hearing, and a page that changes a chart is told of it', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const reports = new PageReports();
  const told: string[] = [];
  expect(() =>
    reports.hold(() => {
      reports.tell({}, () => {
        throw new Error('no');
      });
      reports.tell({}, () => reports.hold(() => reports.tell({}, () => void told.push('inner'))));
      throw new Error('of the change');
    }),
  ).toThrow('of the change');
  // What has changed before it threw has changed, so the pages hear of it now and not with some other change.
  expect(told).toEqual(['inner']);
  expect(error).toHaveBeenCalledOnce();
});

test('one whose module has left is not called, but the same one of another module is', () => {
  const reports = new PageReports();
  const told: string[] = [];
  const [a, b] = [{ left: false }, { left: false }];
  const shared = {};
  reports.hold(() => {
    reports.tell(shared, () => void told.push('a'), a);
    reports.tell(shared, () => void told.push('b'), b);
    reports.tell({}, () => void told.push('only b'), b);
    b.left = true;
  });
  expect(told).toEqual(['a']);
});
