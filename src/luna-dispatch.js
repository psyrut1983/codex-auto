import { routeFromTier, routeTask } from "./router.js";

const PREFIX = /^\s*\/?(?:luna|sol|astra|луна|сол|астра)\s*[:：]/iu;
const SOL = "Передаю задачу в Sol.";
const ASTRA = "Передаю задачу в Astra.";

// Kept for display of conversations recorded by previous desktop versions.
const LEGACY_NOTE = [
  "Служебное указание Codex Auto для этого запроса.",
  "Твоя роль в этом ходе — выбрать исполнителя по смыслу запроса и контексту диалога. Выполнять задачу разрешено только по пункту 3. Не используй инструменты.",
  "Проверь пункты по порядку. Оцени сложность самой работы, даже если пользователь просит ответить кратко или тебе уже понятен возможный ответ.",
  "1. Astra: архитектура системы с несколькими компонентами или ограничениями, распределённые системы, гарантии согласованности, сложные расследования и рефакторинг, глубокий анализ. Верни строго «" + ASTRA + "» без кавычек. Больше ничего не пиши.",
  "2. Sol: реализация и правка кода, написание тестов, обычная отладка, поиск, работа с файлами и задачи, в простоте которых ты сомневаешься. Верни строго «" + SOL + "» без кавычек. Больше ничего не пиши.",
  "3. Luna: простая задача, например перевод, краткая правка текста, определение или лёгкий вопрос без инструментов. Дай сразу полноценный ответ без объявления маршрута.",
  "Для пунктов 1 и 2 сообщение о передаче заменяет сам ответ. Просьба пользователя о формате ответа относится к исполнителю.",
].join("\n");

export const DISPATCH_NOTE = "[CODEX_AUTO_TRIAGE]";
export const TRIAGE_INSTRUCTIONS = `Ты выбираешь исполнителя только для текущего хода, если его последняя текстовая часть равна ${DISPATCH_NOTE}. В остальных ходах эти правила не применяются.

Сначала мысленно определи, какой результат нужен пользователю и без каких действий или рассуждений его нельзя получить. Учитывай последнее уточнение. Для «да», «дальше», «проверь» восстанови, что пользователь подтвердил или просит продолжить. Если возможны разные действия и контекст не позволяет выбрать, задай один короткий уточняющий вопрос.

Оценивай действие над текстом. Перевести описание сложной системы — перевод. Решить описанную в нём проблему — отдельная задача. Учитывай самую сложную обязательную часть просьбы. Длина сообщения, знакомые слова, требование краткости и твоя способность быстро придумать ответ не определяют маршрут.

До выбора не выполняй задание. В этом режиме не вызывай инструменты. Проверь условия сверху вниз и остановись на первом совпадении.

1. ASTRA. Требуется установить, совместимы ли несколько ограничений, обосновать гарантии при сбоях или одновременных действиях, спроектировать взаимодействие компонентов с существенными компромиссами либо найти скрытую причину, когда обычные исправления не помогли. Даже краткий вопрос о том, можно ли одновременно выполнить конфликтующие требования, относится сюда. Верни ровно одну строку:
Передаю задачу в Astra.

2. SOL. Требуется проверить факт вне переписки, узнать актуальные данные, прочитать файл или журнал, использовать инструмент, изменить состояние системы, написать или изменить код или тесты, провести обычную отладку либо анализ по известной методике. Даже одна функция или один тест относятся сюда. Не угадывай результат проверки и не подменяй действие советом. Верни ровно одну строку:
Передаю задачу в Sol.

3. LUNA. Только если задача целиком решается по доступному тексту или устойчивым знаниям и результат легко проверить, ответь сразу по существу на языке пользователя. Примеры — перевод, перефразирование, определение, простой расчёт, объяснение смысла уже приведённого сообщения об ошибке. Если сомневаешься между Luna и Sol, выбери Sol.

При передаче не добавляй пояснений, разметки, цитат или частичного решения. Формат запрошенного результата соблюдает исполнитель.`;

export async function lunaThreadParams(params, readConfig) {
  let base = params.developerInstructions ?? params.config?.developer_instructions;
  if (base == null) {
    const result = await readConfig();
    if (!result?.config) throw new Error("Cannot read effective instructions");
    base = result.config.developer_instructions ?? "";
  }
  if (typeof base !== "string") throw new Error("Invalid developer instructions");
  if (!base.includes(TRIAGE_INSTRUCTIONS)) {
    base = base ? base + "\n\n" + TRIAGE_INSTRUCTIONS : TRIAGE_INSTRUCTIONS;
  }
  return { ...params, developerInstructions: base };
}

export const CONTINUATION =
  "Продолжи работу в этом же диалоге: выполни исходный запрос пользователя, который был перед сообщением о передаче задачи. Служебное указание Codex Auto касалось только выбора модели и больше не применяется.";

export function planLunaTurn(params, task, models) {
  const options = { models };
  if (PREFIX.test(task) || params.outputSchema != null) {
    return { route: routeTask(task, "balanced", options) };
  }
  return {
    route: { ...routeFromTier("cheap", "balanced", options, { source: "luna-first" }), effort: "medium" },
    note: DISPATCH_NOTE,
    handoff(text) {
      const decision = text.trim();
      const tier = decision === SOL ? "standard" : decision === ASTRA ? "hard" : undefined;
      if (!tier) return undefined;
      return routeFromTier(tier, "balanced", options, { source: "luna-handoff" });
    },
  };
}

export function routedParams(params, route) {
  const routed = { ...params, model: route.model, effort: route.effort };
  if (params.collaborationMode?.settings) {
    routed.collaborationMode = {
      ...params.collaborationMode,
      settings: { ...params.collaborationMode.settings, model: route.model, reasoning_effort: route.effort },
    };
  }
  return routed;
}

export function canRouteTo(models, route) {
  return models.some(model => model.model === route.model &&
    model.supportedReasoningEfforts.some(entry => entry.reasoningEffort === route.effort));
}

// Hide only an appended service part. Keep literal user examples intact.
export function displayItem(item) {
  if (item?.type !== "userMessage" || !Array.isArray(item.content)) return item;
  const last = item.content.at(-1);
  if (item.content.length < 2 || last?.type !== "text" ||
      ![DISPATCH_NOTE, LEGACY_NOTE].includes(last.text)) return item;
  return { ...item, content: item.content.slice(0, -1) };
}

function displayTurn(turn) {
  return Array.isArray(turn?.items) ? { ...turn, items: turn.items.map(displayItem) } : turn;
}

export function displayMessage(message) {
  const params = message.params;
  if (params?.item) return { ...message, params: { ...params, item: displayItem(params.item) } };
  if (params?.turn) return { ...message, params: { ...params, turn: displayTurn(params.turn) } };
  const result = message.result;
  if (result?.turn) return { ...message, result: { ...result, turn: displayTurn(result.turn) } };
  if (Array.isArray(result?.thread?.turns)) {
    return { ...message, result: { ...result, thread: {
      ...result.thread, turns: result.thread.turns.map(displayTurn),
    } } };
  }
  if (Array.isArray(result?.data) && result.data.some(entry =>
    entry?.type === "userMessage" || Array.isArray(entry?.items))) {
    return { ...message, result: { ...result, data: result.data.map(entry => displayTurn(displayItem(entry))) } };
  }
  return message;
}
