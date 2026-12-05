"""Независимый эталон для exhibit-loan.json по CALCULATION_RULES, без импорта ядра."""
import json
from decimal import Decimal as D
from pathlib import Path

process = json.loads(Path(__file__).with_name("exhibit-loan.json").read_text(encoding="utf-8"), parse_float=D)
steps = process["steps"]

def totals(active, waiting, volume=process["monthly_volume"], rate=process["hourly_cost_rub"]):
    work, wait = sum(active), sum(waiting)
    hours = D(volume) * work / 60
    return (work, wait, work + wait, hours, hours * rate)

source_wait = [s["waiting_min"] for s in steps]
# Базовые допущения по каталогу: ×0.4 для регистрации и уведомления, ×0.6 для проверки акта;
# согласование остаётся ручным. Правка только организационная, 60 → 40 минут ожидания.
scenario_work = [D("8"), D("18"), D("10"), D("2")]
assert totals([s["processing_min"] for s in steps], source_wait) == (65, 95, 160, 650, 585000)
assert totals(scenario_work, source_wait) == (38, 95, 133, 380, 342000)
assert totals(scenario_work, [5, 25, 40, 5]) == (38, 75, 113, 380, 342000)
assert totals(scenario_work, [5, 25, 40, 5], volume=300, rate=1200) == (38, 75, 113, 190, 228000)
print("OK: 4 независимых эталона (работа, ожидание, цикл, ч/мес, ₽/мес)")
