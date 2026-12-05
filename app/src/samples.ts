import type { Process } from './core/model';
import p001 from '../../fixtures/Test data/processes/P001.json';
import p002 from '../../fixtures/Test data/processes/P002.json';
import p003 from '../../fixtures/Test data/processes/P003.json';

export interface Sample {
  id: string;
  name: string;
  steps: number;
  volume: number;
  text: string;
}

function sample(raw: unknown): Sample {
  const process = raw as Process;
  return {
    id: process.process_id,
    name: process.name,
    steps: process.steps.length,
    volume: process.monthly_volume,
    text: JSON.stringify(raw, null, 2),
  };
}

/** Публичные примеры организаторов. Их можно заменить любым валидным JSON по той же схеме. */
export const SAMPLES: Sample[] = [sample(p001), sample(p002), sample(p003)];
