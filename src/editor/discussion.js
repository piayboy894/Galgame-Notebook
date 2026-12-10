import { bulkDialog } from "./row-operations.js";
import { clone } from "../domain/primitives.js";
import { regenRowIds } from "../domain/project.js";
import { rehearseDiscussion } from "./discussion-rehearsal.js";
import {
  addDiscussionTopic,
  discussionScripts,
  exitName,
  newExit,
  newPhrase,
  newReply,
  newStatement,
  replyName,
  speakerName,
  statementEvents,
  statementName,
  topicEvents,
  topicName,
} from "../domain/discussion.js";
import {
  $,
  $$,
  attr,
  btn,
  currentStage,
  esc,
  ib,
  ico,
  option,
  state,
} from "./context.js";
import { closeModal, confirmBox, menu, modal } from "./dialogs.js";
import {
  discussionSelection,
  edit,
  mutate,
  render,
  selectDiscussion,
  toast,
} from "./session.js";

const field = (label, control) =>
  `<label class="field discussion-field"><span>${esc(label)}</span>${control}</label>`;
const input = (id, value, extra = "") =>
  `<input id="${id}" class="input" value="${attr(value)}" ${extra}>`;
const pick = (id, options) =>
  `<select class="input" id="${id}">${options}</select>`;
const submit = (label = "保存") =>
  btn("取消", null, "modal-close") +
  `<button id="discussion-save" class="btn primary">${label}</button>`;
const topicOptions = (d, value) =>
  d.topics.map((t) => option(t.id, topicName(d, t.id), value)).join("");
const statementSummary = (s) =>
  s.phrases.find((p) => p.text.trim())?.text || "待写证词";
const eventMap = (statement) => (statement ? statementEvents : topicEvents);
const suggestions = (id, names) =>
  `<datalist id="${id}">${[...new Set(names.filter(Boolean))].map((n) => `<option value="${attr(n)}"></option>`).join("")}</datalist>`;
const activeClass = (selected) =>
  selected ? ' class="active" aria-current="true"' : "";

export function discussionEditor(stage, scriptTable) {
  const d = stage.discussion;
  const { topic: t, statement: s, owner, reply } = discussionSelection(stage);
  if (!t)
    return `<div class="discussion-empty"><h2>推理讨论</h2><p>从玩家要厘清的第一个问题开始。</p>${btn("添加首个议题", "plus", "disc-topic-add", "primary")}</div>`;
  const topicBar = `<div class="discussion-topicbar">${pick("discussion-topic", topicOptions(d, t.id))}${btn("添加议题", "plus", "disc-topic-add")}${ib("settings", "disc-topic-edit", "议题设置")}${btn("试走", "play", "disc-rehearse", "ghost")}</div>`;
  const nav = `<nav class="discussion-nav" aria-label="议题编排"><header><h3>发言顺序</h3>${btn("添加发言", "plus", "disc-statement-add", "ghost")}</header>
    <button data-act="disc-topic-scripts"${activeClass(!s)}>${ico("layers")}<span>议题公共脚本</span></button>
    ${t.statements.map((part, i) => `<button data-act="disc-statement-open" data-id="${attr(part.id)}"${activeClass(part === s)}><small>${i + 1}</small><span><strong>${esc(speakerName(part, state.project.characters))}</strong><span class="discussion-snippet">${esc(statementSummary(part))}</span></span></button>`).join("")}
    </nav>`;
  const phonePicker = `<div class="discussion-locator">${pick("discussion-part-picker", option("", "议题公共脚本", s?.id || "") + t.statements.map((part, i) => option(part.id, i + 1 + " · " + speakerName(part, state.project.characters) + " · " + statementSummary(part).slice(0, 24), s?.id)).join(""))}${ib("plus", "disc-statement-add", "添加发言")}</div>`;
  const statementBody = s
    ? `<section class="discussion-testimony"><header><h3>${statementName(t, s.id)} · ${esc(speakerName(s, state.project.characters))}</h3>${ib("dots", "disc-statement-menu", "发言操作")}</header>
    ${s.phrases
      .map((p, i) => {
        const visibility = [
          p.afterId && "询问「" + statementName(t, p.afterId) + "」后显现",
          p.condition,
          p.direction && "演出 · " + p.direction,
        ]
          .filter(Boolean)
          .join(" · ");
        return `<div class="discussion-phrase"><span>${i + 1}</span><textarea class="input autosize" rows="1" data-phrase-text="${attr(p.id)}" aria-label="证词短句 ${i + 1}" placeholder="写下玩家会听到的证词">${esc(p.text)}</textarea>${ib("dots", "disc-phrase-menu", "短句操作", `data-id="${attr(p.id)}"`)}${visibility ? `<small>${esc(visibility)}</small>` : ""}</div>`;
      })
      .join(
        "",
      )}${btn("添加短句", "plus", "disc-phrase-add", "ghost")}</section>`
    : "";
  const events = eventMap(s);
  const title = s ? "互动回应" : "议题公共脚本";
  const replies = owner.replies
    .map((r) =>
      option(
        r.id,
        replyName(r, events) + (r.condition ? " · " + r.condition : ""),
        reply?.id,
      ),
    )
    .join("");
  const repeatHint =
    s &&
    reply?.event === "press" &&
    !s.replies.some((r) => r.event === "repeat")
      ? `<div class="discussion-repeat"><small>再次询问沿用询问回应</small>${btn("改写再次询问", "edit", "disc-repeat-write", "ghost")}</div>`
      : "";
  const thread = `<section class="discussion-thread"><header><h3>${title}</h3>${btn(s ? "添加回应" : "添加公共脚本", "plus", "disc-reply-add")}</header>
    ${
      reply
        ? `<div class="discussion-replybar">${pick("discussion-reply", replies)}${ib("settings", "disc-reply-edit", "触发与去向")}${ib("dots", "disc-reply-menu", "回应操作")}</div>
    <p class="discussion-path">${esc(exitName(d, reply.event, reply.exit))}${reply.alternatives.length ? " · " + reply.alternatives.length + " 个条件去向" : ""}</p>
    ${repeatHint}${scriptTable(reply.rows)}${btn("批量录入对白", "file", "disc-bulk", "ghost")}`
        : `<p class="discussion-hint">${s ? "在这段发言上写询问、再次询问或出示证物时的回应。" : "可在开场、证词循环、正常收束或出示错证时插入对白。"} </p>`
    }</section>`;
  return `<div class="discussion-workspace">${topicBar}${phonePicker}<div class="discussion-layout">${nav}<div class="discussion-page script-scroll">${statementBody}${thread}</div></div></div>`;
}

function choose(t, statementId, replyId) {
  selectDiscussion(currentStage(), t.id, statementId, replyId);
  render();
  const scroll = $(".discussion-page");
  if (scroll)
    requestAnimationFrame(() => {
      scroll.scrollTop = 0;
    });
}

export function bindDiscussion(root, stage) {
  const { topic, statement } = discussionSelection(stage);
  if (!topic) return;
  $("#discussion-topic", root).setAttribute("aria-label", "切换议题");
  $("#discussion-topic", root).onchange = (ev) =>
    choose(stage.discussion.topics.find((t) => t.id === ev.target.value));
  $("#discussion-part-picker", root).setAttribute("aria-label", "切换发言");
  $("#discussion-part-picker", root).onchange = (ev) =>
    choose(topic, ev.target.value);
  const replies = $("#discussion-reply", root);
  if (replies) {
    replies.setAttribute(
      "aria-label",
      statement ? "选择互动回应" : "选择公共脚本",
    );
    replies.onchange = (ev) =>
      choose(topic, statement?.id || "", ev.target.value);
  }
  for (const el of $$("[data-phrase-text]", root)) {
    const phrase = statement.phrases.find(
      (p) => p.id === el.dataset.phraseText,
    );
    el.oninput = () => {
      edit("phrase:" + phrase.id, () => {
        phrase.text = el.value;
      });
      const snippet = $(".discussion-nav .active .discussion-snippet", root);
      if (snippet) snippet.textContent = statementSummary(statement);
      const opt = $("#discussion-part-picker", root).selectedOptions[0];
      if (opt)
        opt.textContent =
          topic.statements.indexOf(statement) +
          1 +
          " · " +
          speakerName(statement, state.project.characters) +
          " · " +
          statementSummary(statement).slice(0, 24);
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    };
  }
}

function topicDialog(stage, topic, create) {
  const d = stage.discussion;
  const fields = field(
    "议题名称",
    input(
      "disc-title",
      create ? "" : topic.title,
      'autofocus maxlength="300" placeholder="例如：谁动过值班记录？"',
    ),
  );
  const routes = create
    ? topic
      ? field(
          "加入路线",
          pick(
            "disc-insert",
            option("next", "接在当前议题之后") +
              option("branch", "独立分支，由回应转入"),
          ),
        )
      : ""
    : field("讨论入口", pick("disc-entry", topicOptions(d, d.entryId))) +
      field(
        "正常完成后",
        pick(
          "disc-next",
          option("", "结束讨论，交回主线", topic.nextId) +
            topicOptions(d, topic.nextId),
        ),
      ) +
      (d.topics.length > 1
        ? field(
            "目录位置（仅调整显示顺序）",
            pick(
              "disc-order",
              d.topics
                .map((t, i) =>
                  option(
                    String(i),
                    String(i + 1),
                    String(d.topics.indexOf(topic)),
                  ),
                )
                .join(""),
            ),
          )
        : "") +
      `<label class="discussion-check"><input type="checkbox" id="disc-reset" ${topic.resetReason ? "checked" : ""}>进入本议题时补满推理值</label>`;
  modal(
    create ? "添加议题" : "议题设置",
    fields + routes,
    (!create ? btn("删除议题", "trash", "disc-topic-remove", "ghost") : "") +
      submit(create ? "添加" : "保存"),
  );
  $("#discussion-save").onclick = () => {
    const name = $("#disc-title").value.trim();
    if (!name) return toast("请输入议题名称");
    mutate(() => {
      if (create) {
        const added = addDiscussionTopic(
          d,
          topic,
          name,
          $("#disc-insert")?.value === "branch",
        );
        selectDiscussion(stage, added.id, "");
      } else {
        topic.title = name;
        topic.nextId = $("#disc-next").value;
        topic.resetReason = $("#disc-reset").checked;
        d.entryId = $("#disc-entry").value;
        const order = $("#disc-order");
        if (order && Number(order.value) !== d.topics.indexOf(topic)) {
          d.topics.splice(d.topics.indexOf(topic), 1);
          d.topics.splice(Number(order.value), 0, topic);
        }
      }
    });
    closeModal();
  };
}

function speakerDialog(stage, topic, statement) {
  const characters = state.project.characters;
  const name = statement
    ? characters.find((p) => p.id === statement.speakerId)?.name ||
      statement.speaker
    : "";
  modal(
    statement ? "更改发言人" : "添加发言",
    field(
      "发言人",
      input(
        "disc-speaker",
        name,
        'list="disc-speakers" autocomplete="off" autofocus placeholder="选择角色，或输入临时姓名"',
      ),
    ) +
      suggestions("disc-speakers", [
        ...characters.map((c) => c.name),
        ...stage.discussion.topics.flatMap((t) =>
          t.statements.map((s) => speakerName(s, characters)),
        ),
      ]) +
      (statement
        ? ""
        : field(
            "证词",
            '<textarea class="input" id="disc-initial-phrases" rows="3" placeholder="直接写或粘贴，一行一句"></textarea>',
          )),
    submit(statement ? "保存" : "添加"),
  );
  $("#discussion-save").onclick = () => {
    const value = $("#disc-speaker").value.trim();
    if (!value) return toast("请输入发言人");
    mutate(() => {
      const s = statement || newStatement();
      const person = characters.find((p) => p.name === value);
      s.speakerId = person?.id || "";
      s.speaker = value;
      if (!statement) {
        const phrases = $("#disc-initial-phrases")
          .value.split(/\r?\n/)
          .filter((line) => line.trim());
        if (phrases.length)
          s.phrases = phrases.map((text) => ({ ...newPhrase(), text }));
        topic.statements.push(s);
      }
      selectDiscussion(stage, topic.id, s.id);
    });
    closeModal();
    if (!statement && !topic.statements.at(-1).phrases[0].text)
      $("[data-phrase-text]")?.focus();
  };
}

function phraseDialog(topic, phrase) {
  const sources = topic.statements
    .map((s) =>
      option(
        s.id,
        statementName(topic, s.id) +
          " · " +
          speakerName(s, state.project.characters) +
          " · " +
          statementSummary(s).slice(0, 20),
        phrase.afterId,
      ),
    )
    .join("");
  modal(
    "证词显现与演出",
    field(
      "询问哪段发言后显现",
      pick("disc-after", option("", "无需先询问", phrase.afterId) + sources),
    ) +
      field(
        "其他显现条件",
        input(
          "disc-condition",
          phrase.condition,
          'placeholder="留空表示无需额外条件"',
        ),
      ) +
      field(
        "演出提示",
        input(
          "disc-direction",
          phrase.direction,
          'placeholder="可选，例如说到时间时切近景"',
        ),
      ),
    submit(),
  );
  $("#discussion-save").onclick = () => {
    mutate(() => {
      phrase.afterId = $("#disc-after").value;
      phrase.condition = $("#disc-condition").value.trim();
      phrase.direction = $("#disc-direction").value.trim();
    });
    closeModal();
  };
}

function exitFields(d, event, value) {
  const modes = {
    default: exitName(d, event, newExit()),
    ...(event === "after" ? {} : { complete: "正常完成本议题" }),
    goto: "直接转入议题",
    finish: "结束讨论，交回主线",
  };
  return `<select class="input" data-exit-mode aria-label="回应去向">${Object.entries(
    modes,
  )
    .map(([k, v]) => option(k, v, value.mode))
    .join("")}</select>
    <select class="input" data-exit-topic aria-label="目标议题" ${value.mode === "goto" ? "" : "hidden"}>${topicOptions(d, value.targetId)}</select>
    <input class="input" data-exit-result aria-label="讨论结果" placeholder="结果标记（可选）" value="${attr(value.result)}" ${value.mode === "finish" ? "" : "hidden"}>`;
}
function readExit(container) {
  const mode = $("[data-exit-mode]", container).value;
  return {
    mode,
    targetId: mode === "goto" ? $("[data-exit-topic]", container).value : "",
    result:
      mode === "finish" ? $("[data-exit-result]", container).value.trim() : "",
  };
}

function replyDialog(stage, t, s, owner, reply, event, variant = null) {
  const d = stage.discussion,
    r = reply || newReply(event),
    events = eventMap(s);
  // A repeat variant starts with the chosen inquiry's actual conditions and ending.
  if (variant)
    Object.assign(r, {
      condition: variant.condition,
      exit: clone(variant.exit),
      alternatives: clone(variant.alternatives),
    });
  const sources = reply
    ? []
    : Array.from(discussionScripts(d)).filter(({ reply }) => reply.rows.length);
  const sourceField = sources.length
    ? field(
        "对白底稿（复制后独立编辑）",
        pick(
          "disc-copy-source",
          option("", "从空白写起", variant?.id || "") +
            sources
              .map(({ topic, statement, reply: candidate }) => {
                const label = [
                  topicName(d, topic.id),
                  statement && statementName(topic, statement.id),
                  replyName(candidate, eventMap(statement)),
                  candidate.condition,
                  candidate.rows.find((row) => row.text)?.text?.slice(0, 24),
                ]
                  .filter(Boolean)
                  .join(" / ");
                return option(candidate.id, label, variant?.id);
              })
              .join(""),
        ),
      )
    : "";
  const evidence =
    r.event === "evidence"
      ? field(
          "本次实际出示的证物",
          input(
            "disc-evidence",
            r.evidence,
            'autofocus list="disc-evidence-list" placeholder="选择或输入证物名称"',
          ),
        ) +
        suggestions("disc-evidence-list", [
          ...state.project.investigationPool
            .filter((i) => !i.characterId && !i.temporaryCharacter)
            .map((i) => i.name),
          ...state.project.chapters.flatMap((c) =>
            c.stages.flatMap((st) =>
              Array.from(
                discussionScripts(st.discussion),
                ({ reply }) => reply.evidence,
              ),
            ),
          ),
        ])
      : "";
  const alternative = (a) =>
    `<div class="discussion-alt"><div><input class="input" data-exit-when value="${attr(a.when || "")}" placeholder="例如：玩家选择继续追查" aria-label="去向条件"><button type="button" class="icon-btn" data-alt-remove aria-label="移除条件去向">${ico("close")}</button></div>${exitFields(d, r.event, a)}</div>`;
  modal(
    events[r.event] + " · 触发与去向",
    evidence +
      sourceField +
      `<div class="field"><label>对白结束后<span id="disc-otherwise" ${r.alternatives.length ? "" : "hidden"}>（其余情况）</span></label>
      <div class="discussion-exit" id="disc-exit">${exitFields(d, r.event, r.exit)}</div></div>
    <details class="discussion-conditions" ${r.condition || r.alternatives.length ? "open" : ""}><summary>触发条件与分支去向</summary>
      ${field("回应条件", input("disc-condition", r.condition, 'placeholder="直接写触发条件"'))}
      <div id="disc-alternatives">${r.alternatives.map(alternative).join("")}</div>
      <button type="button" class="btn ghost" id="disc-add-alt">${ico("plus")}条件去向</button></details>`,
    submit(reply ? "保存" : "添加"),
  );
  const alternatives = $("#disc-alternatives");
  $("#disc-add-alt").onclick = () => {
    alternatives.insertAdjacentHTML("beforeend", alternative(newExit()));
    $("#disc-otherwise").hidden = false;
    alternatives.lastElementChild.querySelector("input").focus();
  };
  alternatives.onclick = (ev) => {
    if (ev.target.closest("[data-alt-remove]")) {
      ev.target.closest(".discussion-alt").remove();
      $("#disc-otherwise").hidden = !alternatives.children.length;
    }
  };
  $(".modal-body").onchange = (ev) => {
    if (!ev.target.matches("[data-exit-mode]")) return;
    const box = ev.target.parentElement;
    $("[data-exit-topic]", box).hidden = ev.target.value !== "goto";
    $("[data-exit-result]", box).hidden = ev.target.value !== "finish";
  };
  $("#discussion-save").onclick = () => {
    const evidenceName = $("#disc-evidence")?.value.trim() || "";
    if (r.event === "evidence" && !evidenceName)
      return toast("请填写实际出示的证物");
    const alts = $$(".discussion-alt", alternatives).map((box) => ({
      when: $("[data-exit-when]", box).value.trim(),
      ...readExit(box),
    }));
    if (alts.some((a) => !a.when)) return toast("请填写去向条件");
    mutate(() => {
      r.evidence = evidenceName;
      r.condition = $("#disc-condition").value.trim();
      r.alternatives = alts;
      r.exit = readExit($("#disc-exit"));
      if (!reply) {
        const source = sources.find(
          ({ reply }) => reply.id === $("#disc-copy-source")?.value,
        );
        if (source) r.rows = clone(source.reply.rows).map(regenRowIds);
        // Try this variant before a broader response to the same trigger.
        const fallback = r.condition
          ? owner.replies.findIndex(
              (other) =>
                other.event === r.event &&
                other.evidence === r.evidence &&
                !other.condition.trim(),
            )
          : -1;
        if (fallback >= 0) owner.replies.splice(fallback, 0, r);
        else owner.replies.push(r);
      }
      selectDiscussion(stage, t.id, s?.id || "", r.id);
    });
    closeModal();
  };
}

function listActions(list, value, remove) {
  const position = list.indexOf(value);
  return [
    ...[
      [-1, "上移", "up"],
      [1, "下移", "down"],
    ].map(([delta, label, icon]) => ({
      label,
      icon,
      disabled: !list[position + delta],
      click: () =>
        mutate(() => {
          list.splice(position, 1);
          list.splice(position + delta, 0, value);
        }),
    })),
    null,
    { label: "删除", icon: "trash", danger: true, click: remove },
  ];
}
function removeFrom(list, value, label) {
  confirmBox(
    "删除" + label,
    "删除选中的" + label + "及其内容？",
    () => mutate(() => list.splice(list.indexOf(value), 1)),
    true,
  );
}

export function discussionAction(action, el) {
  const stage = currentStage(),
    d = stage?.discussion;
  if (!d) return;
  const { topic: t, statement: s, owner, reply } = discussionSelection(stage);
  const phrase = s?.phrases.find((p) => p.id === el.dataset.id);
  switch (action) {
    case "disc-rehearse":
      return rehearseDiscussion(stage);
    case "disc-topic-add":
      return topicDialog(stage, t, true);
    case "disc-topic-edit":
      return topicDialog(stage, t, false);
    case "disc-topic-remove": {
      const linked =
        d.topics.some((other) => other !== t && other.nextId === t.id) ||
        Array.from(discussionScripts(d)).some(
          ({ topic, reply }) =>
            topic !== t &&
            [reply.exit, ...reply.alternatives].some(
              (e) => e.targetId === t.id,
            ),
        );
      if (linked || (d.entryId === t.id && d.topics.length > 1))
        return toast("请先更改指向这个议题的入口或接续", true);
      return confirmBox(
        "删除议题",
        "删除“" + t.title + "”及其中全部证词与回应？",
        () =>
          mutate(() => {
            d.topics.splice(d.topics.indexOf(t), 1);
            if (!d.topics.length) d.entryId = "";
            selectDiscussion(stage, d.entryId, "");
          }),
        true,
      );
    }
    case "disc-topic-scripts":
      return choose(t, "");
    case "disc-statement-open":
      return choose(t, el.dataset.id);
    case "disc-statement-add":
      return speakerDialog(stage, t);
    case "disc-statement-menu":
      return menu(el, [
        {
          label: "更改发言人",
          icon: "edit",
          click: () => speakerDialog(stage, t, s),
        },
        ...listActions(t.statements, s, () => {
          if (
            t.statements.some(
              (other) =>
                other !== s && other.phrases.some((p) => p.afterId === s.id),
            )
          )
            return toast("请先更改引用这段发言的证词显现条件", true);
          removeFrom(t.statements, s, "发言");
        }),
      ]);
    case "disc-phrase-add": {
      const p = newPhrase();
      mutate(() => s.phrases.push(p));
      return $(`[data-phrase-text="${p.id}"]`)?.focus();
    }
    case "disc-phrase-menu":
      return menu(el, [
        {
          label: "显现条件与演出",
          icon: "settings",
          click: () => phraseDialog(t, phrase),
        },
        ...listActions(s.phrases, phrase, () =>
          removeFrom(s.phrases, phrase, "短句"),
        ),
      ]);
    case "disc-bulk":
      return bulkDialog();
    case "disc-repeat-write":
      return replyDialog(stage, t, s, owner, null, "repeat", reply);
    case "disc-reply-add":
      return menu(
        el,
        Object.entries(eventMap(s)).map(([event, label]) => ({
          label,
          click: () => {
            const inquiry =
              event === "repeat" &&
              (reply?.event === "press"
                ? reply
                : s.replies.find((r) => r.event === "press" && !r.condition));
            replyDialog(stage, t, s, owner, null, event, inquiry || null);
          },
        })),
      );
    case "disc-reply-edit":
      return replyDialog(stage, t, s, owner, reply);
    case "disc-reply-menu":
      return menu(
        el,
        listActions(owner.replies, reply, () =>
          removeFrom(owner.replies, reply, "回应"),
        ),
      );
  }
}
