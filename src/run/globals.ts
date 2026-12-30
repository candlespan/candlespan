/** What a program finds. Every other name goes. */
export const NAMES: ReadonlySet<string> = new Set([
  ...[
    'Object',
    'Array',
    'Number',
    'String',
    'Boolean',
    'Symbol',
    'Math',
    'JSON',
    'Map',
    'Set',
    'WeakMap',
    'WeakSet',
    'RegExp',
    'Promise',
  ],
  ...['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError'],
  ...['Infinity', 'NaN', 'undefined', 'isNaN', 'isFinite', 'parseInt', 'parseFloat', 'Float64Array'],
]);
