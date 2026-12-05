# Архитектура веб-MVP

Веб-приложение — статическая SPA без бэкенда. Пользователь загружает один синтетический процесс в JSON, приложение проверяет его, сохраняет неизменяемый снимок As-Is, показывает анализ и KPI, строит производный To-Be и сравнивает показатели. Все вычисления идут в браузере; статический хостинг отдаёт только сборку. LLM, ML и сетевых вызовов данных в рантайме нет.

Источник схемы — блок Mermaid ниже. Для слайдов и формы сдачи рядом лежит самодостаточный экспорт: [`architecture.svg`](architecture.svg).

## Схема

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"curve": "basis", "nodeSpacing": 26, "rankSpacing": 40}, "theme": "base", "themeVariables": {"fontFamily": "Inter, Arial, sans-serif", "fontSize": "15px", "primaryColor": "#eef2ff", "primaryBorderColor": "#6366f1", "primaryTextColor": "#0f172a", "lineColor": "#64748b", "clusterBkg": "#ffffff", "clusterBorder": "#cbd5e1"}}}%%
flowchart LR
  subgraph HOST["Статический хостинг"]
    BUNDLE["app/dist<br/>HTML · CSS · JS"]
  end

  subgraph BROWSER["Браузер: вся обработка локально, без бэкенда и LLM"]
    subgraph IN["1. Вход и As-Is"]
      direction TB
      UI_IN["UI: импорт и редактор<br/>React + Vite"]
      ASIS["Ajv2020 + семантика<br/>→ As-Is:<br/>неизменяемый снимок"]
      UI_IN -->|"JSON процесса"| ASIS
    end

    subgraph PROC["2. Анализ и KPI"]
      direction TB
      A["Анализ по правилам<br/>сигналы → пороги →<br/>политика"]
      KPI["KPI<br/>минуты · цикл ·<br/>часы · стоимость"]
      G["«Цель → план»<br/>минимальный набор<br/>изменений или<br/>недостижимость"]
      A -->|"вердикты"| G
      KPI -->|"цикл As-Is"| G
    end

    subgraph SCEN["3. Сценарий To-Be"]
      direction TB
      S["Единая проверка<br/>process_id · step_id<br/>правила · допущения"]
      AP["Применение к As-Is<br/>To-Be = As-Is +<br/>сценарий"]
      CTX["Единый контекст<br/>объём и ставка"]
      S -->|"валидный сценарий"| AP
      S -->|"comparison_context"| CTX
    end

    subgraph RES["4. Результат"]
      direction TB
      CMP["Сравнение KPI<br/>As-Is ↔ To-Be"]
      UI_OUT["UI: граф, KPI,<br/>сравнение, объяснения"]
      OUT["Экспорт JSON<br/>to_be.schema.json"]
      CMP -->|"эффект и проценты"| UI_OUT
      UI_OUT -->|"сценарий"| OUT
    end
  end

  HOST -.->|"сборка"| IN
  IN -->|"As-Is"| PROC
  IN -->|"As-Is + правки/импорт"| SCEN
  IN -->|"As-Is"| RES
  PROC -->|"рекомендации и план"| SCEN
  SCEN -->|"To-Be + контекст"| RES

  classDef host fill:#f1f5f9,stroke:#64748b,color:#0f172a;
  classDef core fill:#eef2ff,stroke:#6366f1,color:#1e1b4b;
  classDef data fill:#ecfdf5,stroke:#059669,color:#064e3b;
  classDef ui fill:#fff7ed,stroke:#ea580c,color:#7c2d12;
  classDef out fill:#f0f9ff,stroke:#0284c7,color:#0c4a6e;
  class BUNDLE host;
  class ASIS,KPI,A,G,S,AP,CMP,CTX core;
  class ASIS data;
  class UI_IN,UI_OUT ui;
  class OUT out;
```

Цвета: зелёный — неизменяемый снимок As-Is, индиго — ядро `core/`, оранжевый — интерфейс, голубой — экспорт, серый — статический хостинг.

## Поток данных

1. **Загрузка.** Пользователь открывает статическую сборку; хостинг отдаёт HTML, CSS, JS, схемы и примеры. Дальше приложение работает автономно, без сервера.
2. **Импорт процесса.** JSON процесса (файл или встроенный пример) попадает в `validateProcess`: разбор JSON, проверка по оригинальной `process.schema.json` через `Ajv2020` и семантические проверки `FIELD_GUIDE.md` — уникальные ID, линейная цепочка, ссылки на существующие этапы, неотрицательное время. Ошибки возвращаются в интерфейс понятным текстом.
3. **As-Is.** Валидный процесс превращается в глубоко замороженный снимок `ProcessSnapshot`. Снимок не меняется ни сценарием, ни редактором, ни применением рекомендаций.
4. **Анализ и KPI.** От снимка независимо считаются KPI и правила анализа. Анализ работает только по полям этапов и порогам, без LLM, и даёт вердикт, находки, причины и предложенный сценарий.
5. **Цель → план.** Анализ и KPI As-Is питают планировщик: он либо находит минимальный набор рекомендованных изменений, либо объясняет, почему цель недостижима на выбранном уровне допущений. Для цели по циклу он отдельно оценивает меры против ожидания. При достижимой цели план можно применить как сценарий.
6. **Единая проверка сценария.** Предложенный сценарий, ручные правки, импортированный JSON и сценарий из плана проходят один и тот же `validateScenario`: совпадение `process_id`, допустимые `step_id`, правила `TO_BE_RULES.md`, политики и обязательные допущения. Привилегированного пути нет.
7. **Производный To-Be.** `applyScenario` вычисляет To-Be из неизменяемого As-Is и валидного сценария. Множители считаются от исходных значений As-Is, а не от промежуточного результата. To-Be не хранится: сброс — это пустой сценарий.
8. **Сравнение.** `compareKpi` применяет один и тот же контекст (объём и ставка из `comparison_context` или из As-Is) к As-Is и To-Be и считает эффект, проценты и валютную гипотезу.
9. **Интерфейс и экспорт.** UI рисует граф As-Is и To-Be, KPI, сравнение и объяснения; сценарий можно выгрузить в JSON по `to_be.schema.json`.

## Границы и инварианты

- **Браузер — граница доверия.** Нет бэкенда, базы данных, авторизации и сетевых вызовов данных. Хостинг только отдаёт статические файлы.
- **Нет LLM и ML в рантайме.** Анализ детерминирован и объясним. «AI» может встречаться только как рекомендуемая технология в сценарии, но не выполняется приложением.
- **As-Is неизменяем.** Сценарий и редактор работают с копией-представлением; исходный снимок и загруженный JSON не переписываются.
- **Один валидатор сценария.** Рекомендации, ручной ввод, импорт и план по цели используют общий `validateScenario`; применение — общий `applyScenario`.
- **To-Be производный.** Он всегда вычисляется из As-Is и сценария; множители не накапливаются, повторное применение идемпотентно.
- **Один контекст сравнения.** Объём и ставка действуют одновременно на As-Is и To-Be; эффект — сценарная гипотеза, не ROI.
- **Экспорт совместим со схемой.** `exportScenario` отдаёт только известные поля `to_be.schema.json`.

## Проверка по коду

| Элемент схемы | Где подтверждается |
|---|---|
| Статическая сборка и хостинг | `app/package.json` (`vite build`), `app/dist`; хостинг Object Storage описан в `docs/product-plan.md` §3.2 и `docs/web-team-handoff.md` |
| Импорт JSON процесса | `app/src/App.tsx` — `loadText`, `loadSample`; `app/src/core/json.ts` |
| Ajv2020 и оригинальные схемы | `app/src/core/schemas.ts` — `Ajv2020`, `process.schema.json`, `to_be.schema.json` |
| Семантическая валидация | `app/src/core/validate/index.ts` — `validateProcess`, `validateProcessValue`, `graphIssues` |
| Неизменяемый As-Is | `app/src/core/validate/index.ts` — `deepFreeze`; тип `ProcessSnapshot` в `app/src/core/model.ts` |
| Анализ по правилам | `app/src/core/analysis/index.ts` — `analyze`; пороги и кандидаты в `app/src/core/analysis/catalog.ts` |
| KPI | `app/src/core/kpi/index.ts` — `computeKpi`, `computeDelta`, `resolveContext` |
| «Цель → план» | `app/src/core/goal/index.ts` — `planForGoal`, `validateGoal` |
| Единая проверка сценария | `app/src/core/scenario/index.ts` — `parseScenario`, `validateScenario`; вызовы в `App.tsx` — `commitScenario`, `handleImportScenario`, `handleApplyRecommendations`, `handleApplyPlan` |
| Применение сценария и To-Be | `app/src/core/scenario/index.ts` — `applyScenario`, `withOverride` |
| Сравнение KPI | `app/src/core/scenario/index.ts` — `compareKpi`; `App.tsx` — `comparison` |
| UI: граф, карточки, сравнение | `app/src/components/` — `AsIsView`, `ToBeView`, `StepGraph`, `KpiStrip`, `CompareTable`, `AnalysisView`, `GoalView` |
| Экспорт JSON | `app/src/core/scenario/index.ts` — `exportScenario`; `App.tsx` — `handleExportScenario` |

## Что не входит

Бэкенд, база данных, авторизация, хранение сценариев на сервере, перестройка графа, CSV и свободный текст, диалог с LLM, расчёт ROI и стоимости внедрения. Эти ограничения следуют из [технического задания](technical-spec.md) и [продуктового плана](product-plan.md) §3.
