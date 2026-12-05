import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Process, StepDecision } from '../../src/core/model';
import { isAutomated } from '../../src/core/model';
import { analyze } from '../../src/core/analysis';
import { applyScenario, compareKpi, validateScenario } from '../../src/core/scenario';
import { clone, raw, snapshot } from './helpers';
import { randomProcess } from './generate';

const byStep = (ds: readonly StepDecision[]) => Object.fromEntries(ds.map((d) => [d.step_id, [d.verdict, d.technology]]));

describe('golden-ожидания (docs/methodology.md)', () => {
  it('P001: меняем s1, s2, s3, s6; s4 и s5 ручные; узкое место ожидания — s5', () => {
    const a = analyze(snapshot(raw.P001));
    expect(a.verdict).toBe('improve');
    expect(byStep(a.decisions)).toEqual({
      s1: ['change', 'rules_api'],
      s2: ['change', 'ocr_llm_human_review'],
      s3: ['change', 'rules_api'],
      s4: ['keep', 'manual'],
      s5: ['keep', 'manual'],
      s6: ['change', 'template_automation'],
    });
    expect(a.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id)).toEqual(['s5']);
    expect(a.decisions.find((d) => d.step_id === 's2')!.human_control).toBeTruthy();
  });

  it('P002: меняем s1, s2, s3; s4 ручной; s5 ниже порогов; узкое место — согласование s4', () => {
    const a = analyze(snapshot(raw.P002));
    expect(byStep(a.decisions)).toEqual({
      s1: ['change', 'rules_api'],
      s2: ['change', 'rules_api'],
      s3: ['change', 'llm_assistant'],
      s4: ['keep', 'manual'],
      s5: ['keep', 'none'],
    });
    expect(a.findings.filter((f) => f.kind === 'waiting_bottleneck').map((f) => f.step_id)).toEqual(['s4']);
  });

  it('P09/T10: P003 — «оставить как есть», ноль проблем, причины названы', () => {
    const a = analyze(snapshot(raw.P003));
    expect(a.verdict).toBe('keep_as_is');
    expect(a.findings.filter((f) => f.kind === 'active_hotspot' || f.kind === 'waiting_bottleneck')).toEqual([]);
    expect(a.decisions.every((d) => d.verdict === 'keep')).toBe(true);
    expect(a.reasons.length).toBeGreaterThan(0);
    expect(a.decisions.some((d) => d.technology === 'llm_assistant')).toBe(false);
  });

  it('P003 даёт «оставить» и по порогам: без роли «Сервис» вывод тот же', () => {
    const p = clone(raw.P003);
    p.steps.forEach((s) => (s.role = 'Оператор'));
    expect(analyze(snapshot(p)).verdict).toBe('keep_as_is');
  });
});

describe('правила выбора технологии', () => {
  it('T08: rule_check → rules_api, LLM отвергнута с причиной', () => {
    const d = analyze(snapshot(raw.P001)).decisions.find((x) => x.step_id === 's3')!;
    expect(d.technology).toBe('rules_api');
    expect(d.rejected.find((r) => r.technology === 'llm_assistant')?.reason).toMatch(/детерминирован/);
  });

  it('у каждой рекомендации есть проблема, признаки, обоснование, риски, ограничения, допущения и отвергнутые варианты', () => {
    for (const p of [raw.P001, raw.P002]) {
      for (const d of analyze(snapshot(p)).decisions.filter((x) => x.verdict === 'change')) {
        expect(d.problem).toBeTruthy();
        expect(d.signals.length).toBeGreaterThan(0);
        expect(d.rationale).toBeTruthy();
        expect(d.risks.length).toBeGreaterThan(0);
        expect(d.constraints.length).toBeGreaterThan(0);
        expect(d.assumptions.length).toBeGreaterThan(0);
        expect(d.rejected.length).toBeGreaterThan(0);
        expect(d.effect!.cautious.processing_factor).toBeGreaterThanOrEqual(d.effect!.base.processing_factor);
        expect(d.effect!.base.processing_factor).toBeGreaterThanOrEqual(d.effect!.bold.processing_factor);
      }
    }
  });

  it('classic_ml — только при явном условии (expert_judgment, не manual_only, объём ≥ 1000, ошибки ≥ 5%)', () => {
    const p = clone(raw.P001);
    p.steps[3].automation_policy = 'human_review';
    p.steps[3].error_rate = 0.12;
    const d = analyze(snapshot(p)).decisions[3];
    expect(d.technology).toBe('classic_ml');
    expect(d.human_control).toBeTruthy();
    p.steps[3].error_rate = 0.01;
    const d2 = analyze(snapshot(p)).decisions[3];
    expect(d2.technology).toBe('manual');
    expect(d2.rejected.find((r) => r.technology === 'classic_ml')?.reason).toMatch(/1\s000 заявок\/мес/);
  });

  it('approval никогда не автоматизируется, даже при политике allow', () => {
    const p = clone(raw.P001);
    p.steps[4].automation_policy = 'allow';
    expect(analyze(snapshot(p)).decisions[4]).toMatchObject({ verdict: 'keep', technology: 'manual' });
  });
});

describe('рекомендованный сценарий', () => {
  it('проходит validateScenario и не меняет ожидание (P15)', () => {
    for (const p of [raw.P001, raw.P002, raw.P003]) {
      const s = snapshot(p);
      const a = analyze(s);
      expect(validateScenario(s, a.recommended).filter((i) => i.severity === 'error')).toEqual([]);
      const t = applyScenario(s, a.recommended);
      expect(t.steps.map((x) => x.waiting_min)).toEqual(s.steps.map((x) => x.waiting_min));
    }
  });

  it('P001: базовый эффект 68 → 45,8 мин активного времени', () => {
    const s = snapshot(raw.P001);
    expect(compareKpi(s, analyze(s).recommended).to_be.active_minutes).toBeCloseTo(45.8, 9);
  });

  it('P10/P14: manual_only не автоматизирован; у human_review с автоматизацией есть human_control', () => {
    const s = snapshot(raw.P001);
    for (const o of analyze(s).recommended.step_overrides) {
      const step = s.steps.find((x) => x.step_id === o.step_id)!;
      if (step.automation_policy === 'manual_only') expect(isAutomated(o.technology)).toBe(false);
      if (step.automation_policy === 'human_review' && isAutomated(o.technology)) expect(o.human_control).toBeTruthy();
    }
  });
});

describe('без зашитых ответов', () => {
  it('переименование всех id и названий не меняет вердикты', () => {
    for (const p of [raw.P001, raw.P002, raw.P003]) {
      const q: Process = clone(p);
      const map = new Map(q.steps.map((s, i) => [s.step_id, `renamed_${i}_${s.step_id.length * 7}`]));
      q.process_id = 'RENAMED';
      q.name = 'Другой процесс';
      q.steps.forEach((s, i) => {
        s.step_id = map.get(s.step_id)!;
        s.name = `Этап номер ${i}`;
        s.next_steps = s.next_steps.map((n) => map.get(n)!);
      });
      const a = analyze(snapshot(p));
      const b = analyze(snapshot(q));
      expect(b.verdict).toBe(a.verdict);
      expect(b.decisions.map((d) => [d.verdict, d.technology])).toEqual(a.decisions.map((d) => [d.verdict, d.technology]));
    }
  });

  it('в коде анализа и цели нет литералов id и названий из примеров', () => {
    const core = fileURLToPath(new URL('../../src/core', import.meta.url));
    const dirs = ['analysis', 'goal'].map((d) => join(core, d));
    const forbidden = [/\bP00\d\b/, /['"`]s\d['"`]/];
    for (const p of [raw.P001, raw.P002, raw.P003]) for (const s of p.steps) forbidden.push(new RegExp(s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    for (const dir of dirs) {
      for (const f of readdirSync(dir)) {
        const src = readFileSync(join(dir, f), 'utf8');
        for (const re of forbidden) expect(src, `${f}: ${re}`).not.toMatch(re);
      }
    }
  });

  it('детерминизм: одинаковый вход — одинаковый результат', () => {
    const s = snapshot(raw.P001);
    expect(analyze(s)).toEqual(analyze(s));
  });

  it('анализ не зависит от условий сравнения и правок To-Be', () => {
    const s = snapshot(raw.P001);
    const before = analyze(s);
    compareKpi(s, { ...raw.S001, comparison_context: { monthly_volume: 9999, hourly_cost_rub: 1 } });
    expect(analyze(s)).toEqual(before);
  });
});

describe('свойства на 300 сгенерированных процессах', () => {
  it('рекомендация валидна, manual_only не автоматизирован, ожидание не тронуто, у human_review есть контроль', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = snapshot(randomProcess(seed, 30));
      const a = analyze(s);
      expect(a.decisions).toHaveLength(s.steps.length);
      expect(validateScenario(s, a.recommended).filter((i) => i.severity === 'error'), `seed ${seed}`).toEqual([]);
      const t = applyScenario(s, a.recommended);
      t.steps.forEach((x, i) => {
        expect(x.waiting_min).toBe(s.steps[i].waiting_min);
        if (s.steps[i].automation_policy === 'manual_only') expect(isAutomated(x.technology!)).toBe(false);
        if (s.steps[i].automation_policy === 'human_review' && isAutomated(x.technology!)) expect(x.override?.human_control).toBeTruthy();
      });
      if (a.verdict === 'keep_as_is') expect(a.reasons.length).toBeGreaterThan(0);
    }
  });
});

describe('тексты после ревью', () => {
  const one = (step: Partial<Process['steps'][number]>, extra: Partial<Process> = {}): Process => ({
    process_id: 'T', name: 'Тест', monthly_volume: 1000, hourly_cost_rub: 1000,
    steps: [{ step_id: 'a', name: 'A', role: 'Оператор', action_type: 'data_entry', processing_min: 10, waiting_min: 0, automation_policy: 'allow', next_steps: [], ...step }],
    ...extra,
  });

  it('«ниже порога» называет только непройденные пороги и не говорит об окупаемости', () => {
    const d = analyze(snapshot(raw.P002)).decisions[4];
    expect(d.rationale).toMatch(/3,2 ч\/мес меньше 8 ч\/мес/);
    expect(d.rationale).not.toMatch(/мин на заявку меньше/);
    for (const r of d.rejected) expect(r.reason).not.toMatch(/окупит/);
  });

  it('вывод «оставить» называет фактические причины: политика, тип other', () => {
    const p: Process = {
      process_id: 'T', name: 'Тест', monthly_volume: 1000, hourly_cost_rub: 1000,
      steps: [
        { step_id: 'a', name: 'A', role: 'Эксперт', action_type: 'expert_judgment', processing_min: 120, waiting_min: 0, automation_policy: 'manual_only', next_steps: ['b'] },
        { step_id: 'b', name: 'B', role: 'Оператор', action_type: 'other', processing_min: 90, waiting_min: 0, automation_policy: 'allow', next_steps: [] },
      ],
    };
    const a = analyze(snapshot(p));
    expect(a.verdict).toBe('keep_as_is');
    const text = a.reasons.join(' ');
    expect(text).toMatch(/только вручную: 1/);
    expect(text).toMatch(/other.*: 1/);
    expect(text).not.toMatch(/ниже порога/);
    expect(a.decisions[1].rejected.every((r) => /Недостаточно признаков/.test(r.reason))).toBe(true);
  });

  it('роль «Сервис» в любом регистре: этап считаем автоматизированным, минуты в KPI, большое время подсвечено', () => {
    for (const role of ['Сервис', ' сервис ', 'СЕРВИС']) {
      const d = analyze(snapshot(one({ role, processing_min: 120 }))).decisions[0];
      expect(d).toMatchObject({ verdict: 'keep', technology: 'none' });
      expect(d.rationale).toMatch(/учитываются в KPI/);
      expect(d.rationale).toMatch(/проверьте/);
      expect(d.rejected.some((r) => r.technology === 'manual' || r.technology === 'none')).toBe(false);
    }
  });

  it('«проверьте» для «Сервиса» с ручным типом действия тоже работает', () => {
    const d = analyze(snapshot(one({ role: 'Сервис', action_type: 'approval', processing_min: 100 }))).decisions[0];
    expect(d.rationale).toMatch(/проверьте/);
  });

  it('политика важнее роли «Сервис»', () => {
    const d = analyze(snapshot(one({ role: 'Сервис', automation_policy: 'manual_only' }))).decisions[0];
    expect(d.technology).toBe('manual');
    expect(d.rationale).toMatch(/только вручную/);
    expect(d.rejected).toHaveLength(6);
  });

  it('числа в текстах по-русски: множитель с запятой, объём с «заявок/мес»', () => {
    const d = analyze(snapshot(raw.P001)).decisions[0];
    expect(d.effect!.base.assumption).toMatch(/× 0,4/);
    const p = clone(raw.P001);
    p.monthly_volume = 12000;
    p.steps[3].automation_policy = 'human_review';
    const ml = analyze(snapshot(p)).decisions[3];
    expect(ml.rejected.find((r) => r.technology === 'classic_ml')!.reason).toMatch(/заявок\/мес/);
  });
});
