import { seal } from '../run/seal.ts';
import { startPart, type WorkerGlobal } from './worker-part.ts';

// The entry of what runs in a Worker, in front of the program.
startPart(globalThis as unknown as WorkerGlobal, seal);
