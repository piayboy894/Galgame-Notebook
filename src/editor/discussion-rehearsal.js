import {
  discussionScripts,
  exitName,
  newExit,
  replyName,
  speakerName,
  statementEvents,
  statementName,
  topicEvents,
  topicName,
} from "../domain/discussion.js";
import { $, $$, attr, btn, esc, option, state } from "./context.js";
import { modal, previewRow } from "./dialogs.js";

// The writer supplies the truth of prose conditions, including choices made in a reply.
export function rehearseDiscussion(stage) {
  const d = stage.discussion,
    scripts = Array.from(discussionScripts(d));
  const evidence = [
    ...new Set(
      scripts
        .filter(({ reply }) => reply.event === "evidence")
        .map(({ reply }) => reply.evidence),
    ),
  ];
  const conditions = [
    ...new Set(
      [
        ...d.topics.flatMap((t) =>
          t.statements.flatMap((s) => s.phrases.map((p) => p.condition)),
        ),
        ...scripts.flatMap(({ reply }) => [
          reply.condition,
          ...reply.alternatives.map((a) => a.when),
        ]),
      ].filter(Boolean),
    ),
  ];
  const checked = new Set(),
    pressed = new Set(),
    revealed = new Set();
  let topic,
    statementId,
    currentEvidence = "",
    pending,
    outcome = "";
  const matches = (condition) => !condition || checked.has(condition);
  const first = (list, event, item = "") =>
    list.find(
      (r) =>
        r.event === event &&
        matches(r.condition) &&
        (event !== "evidence" || r.evidence === item),
    );
  const visible = (s) =>
    s.phrases.filter((p) => {
      if ((!p.afterId || pressed.has(p.afterId)) && matches(p.condition))
        revealed.add(p.id);
      return revealed.has(p.id);
    });
  const flags = () =>
    conditions.length
      ? `<details class="discussion-facts"><summary>本次满足的文字条件</summary>${conditions.map((c, i) => `<label><input type="checkbox" data-fact="${i}" ${checked.has(c) ? "checked" : ""}>${esc(c)}</label>`).join("")}</details>`
      : "";
  function begin(id) {
    topic = d.topics.find((t) => t.id === id);
    revealed.clear();
    pressed.clear();
    statementId = "";
    pending = null;
    if (topic) {
      const before = first(topic.replies, "before");
      if (before) pending = { event: "before", reply: before };
    }
    draw();
  }
  function closeResponse() {
    const { event, reply, asked } = pending;
    pending = null;
    if (asked) pressed.add(asked);
    const e =
      reply?.alternatives.find((a) => matches(a.when)) ||
      reply?.exit ||
      newExit();
    if (e.mode === "finish") {
      outcome = e.result;
      return begin("");
    }
    if (e.mode === "goto") return begin(e.targetId);
    if (e.mode === "complete") {
      const after = first(topic.replies, "after");
      if (!after) return begin(topic.nextId);
      pending = { event: "after", reply: after };
    } else if (event === "after") return begin(topic.nextId);
    draw();
  }
  function interact(s, press) {
    let event, reply;
    if (press) {
      const repeat = pressed.has(s.id);
      event = repeat ? "repeat" : "press";
      reply =
        first(s.replies, event) ||
        (repeat ? first(s.replies, "press") : undefined);
    } else {
      const accepted = s.replies.some(
        (r) => r.event === "evidence" && r.evidence === currentEvidence,
      );
      event = accepted ? "evidence" : "failure";
      reply =
        first(s.replies, event, currentEvidence) ||
        (accepted ? undefined : first(topic.replies, "failure"));
    }
    pending = { event, reply, asked: press ? s.id : "" };
    draw();
  }
  const close = btn("关闭", null, "modal-close");
  function draw() {
    const root = $("#discussion-walk"),
      detail = root.querySelector("details")?.open;
    const title = topic ? topicName(d, topic.id) : "讨论已结束";
    let body = "",
      active;
    if (!topic) body = `<p>交回主线${outcome ? " · " + esc(outcome) : ""}</p>`;
    else if (pending) {
      const { reply, event } = pending;
      const label = reply
        ? replyName(
            reply,
            topic.replies.includes(reply) ? topicEvents : statementEvents,
          )
        : statementEvents[event] || topicEvents[event];
      const e =
        reply?.alternatives.find((a) => matches(a.when)) ||
        reply?.exit ||
        newExit();
      body = `<h4>${esc(label)}</h4>${event === "failure" ? "<p>错证，按游戏规则扣推理值。</p>" : ""}
        <div class="readable-preview">${reply?.rows.map(previewRow).join("") || "<p>此处没有额外对白。</p>"}</div>
        <p class="discussion-path">${esc(exitName(d, event, e))}</p><button class="btn primary" id="walk-continue">读完继续</button>`;
    } else {
      const available = topic.statements.filter((s) => visible(s).length);
      active = available.find((s) => s.id === statementId) || available[0];
      body = active
        ? `<select id="walk-part" class="input" aria-label="选择可见发言">${available.map((s) => option(s.id, statementName(topic, s.id) + " · " + speakerName(s, state.project.characters), active.id)).join("")}</select>
        <div class="readable-preview">${visible(active)
          .map((p) => "<p>" + esc(p.text) + "</p>")
          .join("")}</div>
        <div class="discussion-walk-actions"><button class="btn" id="walk-press">${pressed.has(active.id) ? "再次询问" : "询问"}</button>
        <select id="walk-evidence" class="input" aria-label="本次出示证物">${option("", "其他证物", currentEvidence) + evidence.map((v) => option(v, v, currentEvidence)).join("")}</select><button class="btn" id="walk-object">出示反对</button></div>`
        : "<p>当前没有可见证词，请核对显现条件。</p>";
      if (available.length && topic.replies.some((r) => r.event === "loop"))
        body +=
          '<button class="btn ghost" id="walk-loop">读完一遍证词</button>';
    }
    root.innerHTML = `<h3>${esc(title)}</h3>${body}${topic ? flags() : ""}`;
    if (detail && root.querySelector("details"))
      root.querySelector("details").open = true;
    for (const el of $$("[data-fact]", root))
      el.onchange = () => {
        const c = conditions[+el.dataset.fact];
        if (el.checked) checked.add(c);
        else checked.delete(c);
        draw();
      };
    if ($("#walk-part"))
      $("#walk-part").onchange = (ev) => {
        statementId = ev.target.value;
        draw();
      };
    if ($("#walk-evidence"))
      $("#walk-evidence").onchange = (ev) => {
        currentEvidence = ev.target.value;
      };
    if ($("#walk-press"))
      $("#walk-press").onclick = () => interact(active, true);
    if ($("#walk-object"))
      $("#walk-object").onclick = () => interact(active, false);
    if ($("#walk-loop"))
      $("#walk-loop").onclick = () => {
        pending = { event: "loop", reply: first(topic.replies, "loop") };
        draw();
      };
    if ($("#walk-continue")) $("#walk-continue").onclick = closeResponse;
  }
  modal(
    "试走讨论",
    '<div id="discussion-walk"></div>',
    '<button class="btn" id="walk-start">从入口开始</button>' + close,
    true,
  );
  $("#walk-start").onclick = () => {
    outcome = "";
    begin(d.entryId);
  };
  begin(d.entryId);
}
