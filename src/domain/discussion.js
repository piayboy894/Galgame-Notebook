import { uid } from "./primitives.js";

export const topicEvents = {
  before: "开场",
  loop: "证词循环一遍后",
  after: "公共结论",
  failure: "通用错证回应",
};
export const statementEvents = {
  press: "询问",
  repeat: "再次询问",
  evidence: "出示有效证物",
  failure: "出示错误证物",
};
export const discussionReadingRule =
  "证词循环，同一发言共用回应。按询问或实际出示的证物取首条满足条件的回应。再次询问默认沿用询问。错证扣推理值，优先用发言回应，其次用议题通用回应。";
export const discussionExitRule =
  "互动回应读完默认返回证词。正常完成先读公共结论，再走默认接续；直接转入或结束跳过原议题结论。重入议题会重置询问与证词显现，推理值默认沿用。";

export const newDiscussion = () => ({ entryId: "", topics: [] });
export const newPhrase = () => ({
  id: uid("phrase"),
  text: "",
  afterId: "",
  condition: "",
  direction: "",
});
export const newStatement = () => ({
  id: uid("statement"),
  speakerId: "",
  speaker: "",
  phrases: [newPhrase()],
  replies: [],
});
export const newTopic = (title) => ({
  id: uid("topic"),
  title,
  nextId: "",
  resetReason: false,
  statements: [],
  replies: [],
});
export const newExit = (mode = "default") => ({
  mode,
  targetId: "",
  result: "",
});
export const newReply = (event) => ({
  id: uid("reply"),
  event,
  condition: "",
  evidence: "",
  rows: [],
  alternatives: [],
  exit: newExit(event === "evidence" ? "complete" : "default"),
});

export function addDiscussionTopic(
  discussion,
  previous,
  title,
  branch = false,
) {
  const topic = newTopic(title);
  if (previous && !branch) {
    topic.nextId = previous.nextId;
    previous.nextId = topic.id;
  }
  const index =
    previous && !branch
      ? discussion.topics.indexOf(previous) + 1
      : discussion.topics.length;
  discussion.topics.splice(index, 0, topic);
  if (!discussion.entryId) discussion.entryId = topic.id;
  return topic;
}

export function* discussionScripts(discussion) {
  for (const topic of discussion?.topics || []) {
    for (const reply of topic.replies) yield { topic, reply };
    for (const statement of topic.statements)
      for (const reply of statement.replies) yield { topic, statement, reply };
  }
}

export function normalizeDiscussion(raw, { id, ref, str, arr, parseRow }) {
  const checked = (value, allowed, label) => {
    if (!allowed.includes(value)) throw Error("推理讨论中有未知的" + label);
    return value;
  };
  function parseExit(exit, event) {
    const modes =
      event === "after"
        ? ["default", "goto", "finish"]
        : ["default", "complete", "goto", "finish"];
    const mode = checked(exit?.mode ?? "default", modes, "去向");
    return {
      mode,
      targetId: mode === "goto" ? ref(exit.targetId) : "",
      result: mode === "finish" ? str(exit.result) : "",
    };
  }
  function parseReplies(source, events) {
    return arr(source).map((r) => {
      const event = checked(r.event, Object.keys(events), "回应类型");
      return {
        id: id(r.id),
        event,
        condition: str(r.condition),
        evidence: event === "evidence" ? str(r.evidence) : "",
        rows: arr(r.rows).map((row) => parseRow(row)),
        exit: parseExit(r.exit, event),
        alternatives: arr(r.alternatives).map((a) => ({
          when: str(a.when),
          ...parseExit(a, event),
        })),
      };
    });
  }
  const topics = arr(raw?.topics).map((t) => ({
    id: id(t.id),
    title: str(t.title, "未命名议题"),
    nextId: ref(t.nextId),
    resetReason: t.resetReason === true,
    replies: parseReplies(t.replies, topicEvents),
    statements: arr(t.statements).map((s) => ({
      id: id(s.id),
      speakerId: ref(s.speakerId),
      speaker: str(s.speaker),
      phrases: arr(s.phrases).map((p) => ({
        id: id(p.id),
        text: str(p.text),
        afterId: ref(p.afterId),
        condition: str(p.condition),
        direction: str(p.direction),
      })),
      replies: parseReplies(s.replies, statementEvents),
    })),
  }));
  const discussion = { entryId: ref(raw?.entryId), topics };
  const topicIds = new Set(topics.map((t) => t.id));
  const invalid = (target) => target && !topicIds.has(target);
  if (
    (topics.length && !topicIds.has(discussion.entryId)) ||
    invalid(discussion.entryId) ||
    topics.some((t) => invalid(t.nextId))
  )
    throw Error("推理讨论的入口或默认接续引用了不存在的议题");
  for (const { reply } of discussionScripts(discussion))
    if (
      [reply.exit, ...reply.alternatives].some(
        (e) => e.mode === "goto" && !topicIds.has(e.targetId),
      )
    )
      throw Error("推理讨论的回应引用了不存在的目标议题");
  for (const t of topics) {
    const speakers = new Set(t.statements.map((s) => s.id));
    if (
      t.statements.some((s) =>
        s.phrases.some((p) => p.afterId && !speakers.has(p.afterId)),
      )
    )
      throw Error("证词引用了本议题中不存在的询问来源");
  }
  return discussion;
}

export function regenerateDiscussionIds(discussion, regenRowIds) {
  if (!discussion) return;
  const map = new Map();
  const replace = (obj, type) => {
    const old = obj.id;
    obj.id = uid(type);
    map.set(old, obj.id);
  };
  for (const topic of discussion.topics) {
    replace(topic, "topic");
    for (const s of topic.statements) {
      replace(s, "statement");
      for (const p of s.phrases) replace(p, "phrase");
    }
  }
  const remap = (key) => map.get(key) || "";
  discussion.entryId = remap(discussion.entryId);
  for (const t of discussion.topics) {
    t.nextId = remap(t.nextId);
    for (const s of t.statements)
      for (const p of s.phrases) p.afterId = remap(p.afterId);
  }
  for (const { reply } of discussionScripts(discussion)) {
    replace(reply, "reply");
    for (const e of [reply.exit, ...reply.alternatives])
      e.targetId = remap(e.targetId);
    reply.rows.forEach(regenRowIds);
  }
}

export function topicName(d, id) {
  const i = d.topics.findIndex((t) => t.id === id);
  return i < 0
    ? "结束讨论，交回主线"
    : "议题 " + (i + 1) + " · " + d.topics[i].title;
}
export const statementName = (t, id) =>
  "发言 " + (1 + t.statements.findIndex((s) => s.id === id));
export const speakerName = (s, characters) =>
  characters.find((p) => p.id === s.speakerId)?.name || s.speaker || "未署名";
export function replyName(reply, events) {
  return reply.event === "evidence"
    ? "出示「" + (reply.evidence || "待填证物") + "」"
    : events[reply.event];
}
export function exitName(d, event, e) {
  if (e.mode === "complete") return "正常完成本议题";
  if (e.mode === "goto") return "直接转入" + topicName(d, e.targetId);
  if (e.mode === "finish")
    return (
      "结束讨论，交回主线" + (e.result ? "（结果：" + e.result + "）" : "")
    );
  return (
    { after: "走默认接续", before: "开始播放证词", loop: "再次循环证词" }[
      event
    ] || "返回本议题证词"
  );
}

// One outline supplies the reading view and all Markdown export scopes.
export function* discussionOutline(d, characters) {
  if (!d.topics.length) {
    yield { text: "尚无议题" };
    return;
  }
  yield { text: "入口 → " + topicName(d, d.entryId), kind: "entry" };
  function* replies(list, events) {
    for (const r of list) {
      yield {
        text:
          replyName(r, events) +
          (r.condition ? "（当" + r.condition + "）" : ""),
        kind: "trigger",
        reply: r,
      };
      if (r.rows.length) yield { rows: r.rows, reply: r };
      for (const alt of r.alternatives)
        yield { text: "若" + alt.when + " → " + exitName(d, r.event, alt) };
      yield {
        text:
          (r.alternatives.length ? "否则 → " : "↳ ") +
          exitName(d, r.event, r.exit),
        kind: "exit",
        reply: r,
      };
    }
  }
  for (const t of d.topics) {
    yield {
      text: topicName(d, t.id),
      kind: "topic",
      entry: t.id === d.entryId,
    };
    yield {
      text:
        "默认接续 → " +
        topicName(d, t.nextId) +
        (t.resetReason ? "；进入本议题时补满推理值" : ""),
    };
    yield* replies(
      t.replies.filter((r) => r.event === "before"),
      topicEvents,
    );
    for (const s of t.statements) {
      yield {
        text: statementName(t, s.id) + " · " + speakerName(s, characters),
        kind: "statement",
      };
      for (const p of s.phrases) {
        const conditions = [
          p.afterId && "询问「" + statementName(t, p.afterId) + "」后",
          p.condition,
        ].filter(Boolean);
        yield {
          text:
            (conditions.length
              ? "〔显现：" + conditions.join(" 且 ") + "〕"
              : "") +
            (p.text || "〔证词待写〕") +
            (p.direction ? " 〔演出：" + p.direction + "〕" : ""),
          kind: "phrase",
        };
      }
      yield* replies(s.replies, statementEvents);
    }
    const common = t.replies.filter((r) => r.event !== "before");
    if (common.length) {
      yield { kind: "common", text: "议题公共脚本" };
      yield* replies(common, topicEvents);
    }
  }
}

export function discussionIssues(d) {
  if (!d.topics.length) return ["还没有议题"];
  const messages = [],
    outgoing = new Map(),
    canFinish = new Set();
  for (const t of d.topics) {
    const edges = new Set();
    outgoing.set(t.id, edges);
    if (
      !t.statements.some((s) =>
        s.phrases.some(
          (p) => p.text.trim() && !p.afterId && !p.condition.trim(),
        ),
      )
    )
      messages.push(t.title + "没有无条件可见的开场证词，请核对进入条件");
    let completes = false;
    const conclusions = [];
    const record = (e) => {
      if (e.mode === "finish") canFinish.add(t.id);
      if (e.mode === "goto") edges.add(e.targetId);
      if (e.mode === "complete") completes = true;
    };
    for (const owner of [t, ...t.statements]) {
      const covered = new Set();
      for (const r of owner.replies) {
        const key = r.event + "/" + r.evidence;
        if (covered.has(key)) {
          messages.push(
            t.title +
              "的「" +
              replyName(r, owner === t ? topicEvents : statementEvents) +
              "」被前面的无条件回应覆盖",
          );
          continue;
        }
        if (!r.condition.trim()) covered.add(key);
        if (r.event === "evidence" && !r.evidence.trim())
          messages.push(t.title + "有未指定证物的反对回应");
        if (r.event === "after") conclusions.push(r);
        else [r.exit, ...r.alternatives].forEach(record);
      }
    }
    if (completes) {
      let usesDefault = !conclusions.some((r) => !r.condition.trim());
      for (const r of conclusions)
        for (const e of [r.exit, ...r.alternatives]) {
          if (e.mode === "default") usesDefault = true;
          else record(e);
        }
      if (usesDefault) {
        if (t.nextId) edges.add(t.nextId);
        else canFinish.add(t.id);
      }
    }
  }
  const visit = new Set([d.entryId]);
  for (const id of visit)
    for (const next of outgoing.get(id) || []) visit.add(next);
  for (const t of d.topics)
    if (!visit.has(t.id)) messages.push(t.title + "没有从入口可达的路线");
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, edges] of outgoing)
      if (
        !canFinish.has(id) &&
        [...edges].some((next) => canFinish.has(next))
      ) {
        canFinish.add(id);
        changed = true;
      }
  }
  for (const t of d.topics)
    if (visit.has(t.id) && !canFinish.has(t.id))
      messages.push(t.title + "没有通往讨论结束的去向");
  return messages;
}
