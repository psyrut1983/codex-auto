                                                            

/** Defaults based on the model catalog exposed by recent Codex CLI versions. */
export const DEFAULT_MODELS                       = {
  cheap: "gpt-6-luna",
  standard: "gpt-6.2-sol",
  hard: "gpt-6.3-astra",
};

const signals                                                            = [
  { weight: 5, label: "architecture/security/high-risk work", pattern: /架构设计|系统设计|安全审计|威胁建模|漏洞|architecture|system design|security audit|threat model|vulnerability/ },
  { weight: 4, label: "cross-module or broad refactor", pattern: /重构|迁移|跨模块|多模块|全局改造|refactor|migration|cross.?module|multiple modules|large.?scale/ },
  { weight: 3, label: "concurrency or difficult diagnosis", pattern: /并发|死锁|竞态|性能瓶颈|内存泄漏|根因|race condition|deadlock|concurrency|performance bottleneck|memory leak|root cause/ },
  { weight: 2, label: "multi-file implementation or debugging", pattern: /多文件|实现功能|新增功能|调试|修复复杂|implement|feature|debug|complex bug|multiple files/ },
  { weight: 1, label: "code change or analysis", pattern: /代码|项目|程序|函数|模块|code|project|program|function|module/ },
];
const simplePattern = /解释|翻译|格式化|总结|列出|说明|改写|explain|translate|format|summari[sz]e|list|rewrite|what does/;

                               
                                         
 

export function routeFromTier(
  requestedTier      ,
  mode      ,
  options               = {},
  details                                                                                     = {},
)        {
  if (!["balanced", "economy", "quality"].includes(mode)) throw new Error(`Invalid routing mode: ${mode}`);
  let tier = requestedTier;
  if (mode === "economy" && tier === "hard") tier = "standard";
  if (mode === "quality" && tier === "cheap") tier = "standard";
  const effort         = tier === "hard" ? "high" : tier === "standard" ? "medium" : "low";
  return {
    tier,
    model: options.models?.[tier] ?? DEFAULT_MODELS[tier],
    effort,
    score: details.score,
    reason: details.reason ?? `${mode} mode: selected by ${details.source ?? "router"}`,
    source: details.source,
    confidence: details.confidence,
  };
}

function originalRoute(task        , mode       = "balanced", options               = {})        {
  if (!["balanced", "economy", "quality"].includes(mode)) throw new Error(`Invalid routing mode: ${mode}`);
  const text = task.toLocaleLowerCase();
  let score = 0;
  const matched           = [];
  for (const signal of signals) {
    if (signal.pattern.test(text)) {
      score += signal.weight;
      matched.push(signal.label);
    }
  }
  if (text.length > 500) score += 1;
  if (text.length > 1800) score += 1;

  let tier      ;
  if (mode === "quality") tier = score >= 4 ? "hard" : "standard";
  else if (mode === "economy") tier = score >= 5 ? "standard" : "cheap";
  else if (score >= 4) tier = "hard";
  else if (score <= 1 && simplePattern.test(text)) tier = "cheap";
  else tier = "standard";

  const reason = matched.length ? `${matched.join("; ")} (score ${score})` : simplePattern.test(text) ? "straightforward informational task" : "default development workload";
  return routeFromTier(tier, mode, options, { score, reason: `${mode} mode: ${reason}`, source: "rules" });
}

export function routeTask(task        , mode       = "balanced", options               = {})        {
  const t = task.toLowerCase().replaceAll("ё","е").trim();
  const pick = (tier     ) => routeFromTier(tier, mode, options, {source:"rules"});
  const pin = t.match(/^\/?(luna|sol|astra|луна|сол|астра)\s*[:：]/u);
  if(pin) return pick(/^(luna|луна)$/.test(pin[1])?"cheap":/^(astra|астра)$/.test(pin[1])?"hard":"standard");
  const simple = /^(пожалуйста[ ,]+)?(переведи|перевод |исправь (опечат|ошибки в тексте|орфограф|пунктуац)|проверь (орфограф|пунктуац)|сократи|перефразируй|перепиши текст|отформатируй|сделай кратк|кратко (изложи|перескажи)|напиши (коротк|письмо|поздравление)|поздравь|translate|rewrite|summarize)/u;
  if(simple.test(t) && t.length<4000 && !/и (проанализируй|исследуй|реализуй|проверь безопасность|спроектируй)/.test(t)) return pick("cheap");
  if(/спроектиру|разработай архитектур|архитектур[уыа] (систем|прилож|проект)|аудит безопасност|проведи аудит|угроз|уязвимост|взаимоблокиров|гонк[аиу] (данных|потоков)|утечк[аиу] памят|первопричин|сложн.{0,12}(ошиб|баг|задач|анализ)|глубок.{0,6}(анализ|исследован)|детальн.{0,8}исследован|комплексн.{0,12}(анализ|рефакторинг)|миграци.{0,15}(баз|систем)|без простоя|распределенн.{0,10}систем|многопоточ|несколько модул|deadlock|race condition|memory leak|root cause/.test(t)) return pick("hard");
  if(/реализуй|разработай|настрой|установи|интегрир|автоматизир|отлад|сравни|проанализируй|исследуй|подключи|найди|проверь|исправь|создай|добавь|разберись|подготовь|код|скрипт|таблиц|презентаци|отчет|файл|проект|ошибк|приложени|функци|диагностик/.test(t)) return pick("standard");
  if(t.length<350 && /^(привет|спасибо|здравствуй|добрый |что (такое|значит|означает)|как (перевести|пишется|называется)|скажи|сколько|объясни|обьясни|перечисли|дай определение|посчитай|расскажи кратко|\d+ *[+\-*/])/.test(t)) return pick("cheap");
  return originalRoute(task,mode,options);
}
