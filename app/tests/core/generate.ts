// Генератор валидных процессов для проверки свойств (без внешних зависимостей).
// Доля «тихих» процессов и краевые значения: нулевые времена, ставка 0, огромный объём,
// роль «Сервис» в разном регистре и с пробелами.
import type { ActionType, AutomationPolicy, Process } from '../../src/core/model';
import { ACTION_TYPES, AUTOMATION_POLICIES } from '../../src/core/model';
import { rng } from './helpers';

export function randomProcess(seed: number, maxSteps = 12): Process {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const n = 1 + Math.floor(r() * maxSteps);
  const quiet = r() < 0.25;
  const ids = Array.from({ length: n }, (_, i) => `x${seed}-${i}-${Math.floor(r() * 1e6)}`);
  const volumeRoll = r();
  return {
    process_id: `GEN-${seed}`,
    name: `Сгенерированный ${seed}`,
    monthly_volume: volumeRoll < 0.05 ? 100_000_000 : volumeRoll < 0.15 ? 1 : 1 + Math.floor(r() * 5000),
    hourly_cost_rub: r() < 0.1 ? 0 : Math.round(r() * 3000),
    steps: ids.map((id, i) => {
      const zero = r() < 0.05;
      return {
        step_id: id,
        name: `Операция ${i}`,
        role: r() < 0.15 ? pick(['Сервис', ' сервис ', 'СЕРВИС']) : pick(['Оператор', 'Специалист', 'Аналитик', 'Руководитель']),
        action_type: pick(ACTION_TYPES) as ActionType,
        processing_min: zero ? 0 : quiet ? Math.round(r() * 5) / 10 : Math.round(r() * 600) / 10,
        waiting_min: zero ? 0 : quiet ? Math.round(r() * 5) / 10 : Math.round(r() * 3000) / 10,
        ...(r() < 0.7 ? { error_rate: Math.round(r() * 1000) / 1000 } : {}),
        automation_policy: pick(AUTOMATION_POLICIES) as AutomationPolicy,
        next_steps: i < n - 1 ? [ids[i + 1]] : [],
      };
    }),
  };
}
