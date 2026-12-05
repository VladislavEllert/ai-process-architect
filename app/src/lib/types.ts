import type { ProcessSnapshot } from '../core/model';

/** Step as stored in the frozen As-Is snapshot; readable UI components accept this and ToBeStep. */
export type ReadonlyStep = ProcessSnapshot['steps'][number];
