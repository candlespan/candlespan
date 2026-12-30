import { startPart, type WorkerGlobal } from '../../../src/sandbox/worker-part.ts';

// Our part without the sealing, to see that a program that finds nothing in the real file would find it here.
startPart(globalThis as unknown as WorkerGlobal, () => {});
