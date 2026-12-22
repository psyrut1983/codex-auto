import { routeFromTier, routeTask } from "./router.js";

const PREFIX = /^\s*\/?(?:luna|sol|astra|луна|сол|астра)\s*[:：]/iu;
const SOL = "Передаю задачу в Sol.";
const ASTRA = "Передаю задачу в Astra.";

export const DISPATCH_NOTE = [
  "Служебное указание Codex Auto для этого запроса.",
  "Твоя роль в этом ходе — выбрать исполнителя по смыслу запроса и контексту диалога. Выполнять задачу разрешено только по пункту 3. Не используй инструменты.",
  "Проверь пункты по порядку. Оцени сложность самой работы, даже если пользователь просит ответить кратко или тебе уже понятен возможный ответ.",
  "1. Astra: архитектура системы с несколькими компонентами или ограничениями, распределённые системы, гарантии согласованности, сложные расследования и рефакторинг, глубокий анализ. Верни строго «" + ASTRA + "» без кавычек. Больше ничего не пиши.",
  "2. Sol: реализация и правка кода, написание тестов, обычная отладка, поиск, работа с файлами и задачи, в простоте которых ты сомневаешься. Верни строго «" + SOL + "» без кавычек. Больше ничего не пиши.",
  "3. Luna: простая задача, например перевод, краткая правка текста, определение или лёгкий вопрос без инструментов. Дай сразу полноценный ответ без объявления маршрута.",
  "Для пунктов 1 и 2 сообщение о передаче заменяет сам ответ. Просьба пользователя о формате ответа относится к исполнителю.",
].join("\n");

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

// Keep the routing prompt in model history while showing only the user's text.
export function displayItem(item) {
  if (item?.type !== "userMessage" || !Array.isArray(item.content)) return item;
  const content = item.content.filter(part => part.type !== "text" || part.text !== DISPATCH_NOTE);
  return content.length === item.content.length ? item : { ...item, content };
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
