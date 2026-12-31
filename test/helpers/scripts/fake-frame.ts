import type { OpenedFrame, OpenFrame } from '../../../src/scripts/frame.ts';
import { FORMATS, MESSAGES, type FromFrame, type Problem, type ToFrame } from '../../../src/scripts/messages.ts';
import { compiled } from '../../../src/sandbox/compiled.ts';
import { FakeWorker } from './fake-port.ts';

/** The iframe, which says what the test wants. A source it compiles at once. */
export class FakeFrame implements OpenedFrame {
  there = true;
  readonly started: { readonly worker: number; readonly code: string; readonly says: FakeWorker }[] = [];
  readonly ended: number[] = [];
  readonly url: string;
  private readonly hear: (message: unknown) => void;
  private readonly refused: () => void;

  constructor(url: string, hear: (message: unknown) => void, refused: () => void) {
    this.url = url;
    this.hear = hear;
    this.refused = refused;
  }

  send(message: ToFrame, port?: MessagePort): void {
    if (message.is === 'end') {
      return void this.ended.push(message.worker);
    }
    const { worker } = message;
    const made = 'code' in message ? message : compiled(message.source);
    this.started.push({ worker, code: 'code' in made ? made.code : '', says: new FakeWorker(port!) });
    if ('problem' in made) {
      this.unreadable(worker, made.problem);
    } else if ('source' in message) {
      this.say({ is: 'compiled', worker, code: made.code } satisfies FromFrame);
    }
  }

  remove(): void {
    this.there = false;
  }

  /** Like the real one it is not heard any more after `remove`. */
  say(message: unknown): void {
    if (this.there) {
      this.hear(message);
    }
  }

  hello(changes: object = {}): void {
    this.say({ is: 'hello', messages: [MESSAGES], formats: FORMATS, ...changes } satisfies FromFrame);
  }

  unusable(why: 'origin' | 'worker'): void {
    this.say({ is: 'unusable', why } satisfies FromFrame);
  }

  unreadable(worker: number, problem: Problem | null): void {
    this.say({ is: 'unreadable', worker, problem } satisfies FromFrame);
  }

  /** `ended`, for this Worker. */
  confirm(worker: number): void {
    this.say({ is: 'ended', worker } satisfies FromFrame);
  }

  refuse(): void {
    if (this.there) {
      this.refused();
    }
  }
}

export class FakeFrames {
  readonly opened: FakeFrame[] = [];

  readonly open: OpenFrame = (url, hear, refused) => {
    const frame = new FakeFrame(url, hear, refused);
    this.opened.push(frame);
    return frame;
  };
}
