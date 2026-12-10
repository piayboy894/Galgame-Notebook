import { expect, it } from "vitest";
import { readableDiscussion } from "../src/domain/readable-discussion.js";
import {
  addDiscussionTopic,
  discussionIssues,
  discussionOutline,
  newDiscussion,
  newReply,
  newStatement,
  regenerateDiscussionIds,
} from "../src/domain/discussion.js";
import {
  line,
  newProject,
  normalizeProject,
  regenRowIds,
  stageRowsGroups,
} from "../src/domain/project.js";

function caseFile() {
  const project = newProject(),
    stage = project.chapters[0].stages[0];
  const d = newDiscussion();
  Object.assign(stage, { kind: "discussion", discussion: d });
  const main = addDiscussionTopic(d, null, "谁进过档案室？");
  const end = addDiscussionTopic(d, main, "谁改过时间？");
  const side = addDiscussionTopic(d, main, "备用钥匙", true);
  const witness = newStatement(),
    second = newStatement();
  witness.speaker = "值班员";
  witness.phrases[0].text = "我只看见一人离开。";
  second.speaker = "值班员";
  Object.assign(second.phrases[0], {
    text: "我还听见钥匙声。",
    afterId: witness.id,
  });
  main.statements.push(witness, second);
  for (const topic of [side, end]) {
    const part = newStatement();
    part.phrases[0].text = "这里留有记录。";
    const answer = newReply("evidence");
    answer.evidence = "值班簿";
    part.replies.push(answer);
    topic.statements.push(part);
  }
  const ask = newReply("press");
  ask.rows.push(Object.assign(line(), { text: "我再想想。" }));
  const card = newReply("evidence");
  card.evidence = "登记单";
  const key = newReply("evidence");
  key.evidence = "钥匙";
  Object.assign(key.exit, { mode: "goto", targetId: side.id });
  key.alternatives.push({
    when: "玩家决定结案",
    mode: "finish",
    result: "封存",
    targetId: "",
  });
  witness.replies.push(ask, card, key);
  return { project, stage, d, main, side, end, witness, second, key };
}

it("preserves testimony visibility and conditional routes across saving, cloning and title changes", () => {
  const { project, stage, d, main, side, end, key } = caseFile();
  expect(main.nextId).toBe(end.id);
  expect(key.exit.targetId).toBe(side.id);
  expect(
    stageRowsGroups(stage)
      .flat()
      .map((r) => r.text),
  ).toEqual(["我再想想。"]);
  const cloned = structuredClone(stage);
  cloned.id += "_copy";
  regenerateDiscussionIds(cloned.discussion, regenRowIds);
  project.chapters[0].stages.push(cloned);
  const [saved, copy] = normalizeProject(project).chapters[0].stages;
  expect(saved.discussion).toEqual(d);
  expect(copy.discussion.entryId).toBe(copy.discussion.topics[0].id);
  const [first, last, hidden] = copy.discussion.topics;
  expect(first.nextId).toBe(last.id);
  expect(first.statements[1].phrases[0].afterId).toBe(first.statements[0].id);
  expect(first.statements[0].replies[2].exit.targetId).toBe(hidden.id);
  expect(() => normalizeProject({ ...project, version: 99 })).toThrow();
  side.title = "取证室";
  const outline = Array.from(
    discussionOutline(d, []),
    (p) => p.text || "",
  ).join("\n");
  expect(outline).toContain("直接转入议题 3 · 取证室");
  expect(outline).toContain("询问「发言 1」后");
  expect(outline).toContain("结果：封存");
  expect(outline).not.toContain(side.id);
});

it("checks broken references and detects a reachable loop with no ending", () => {
  const { project, d, witness, main, side, end } = caseFile();
  expect(discussionIssues(d)).toEqual([]);
  end.nextId = end.id;
  expect(discussionIssues(d)).toContain(end.title + "没有通往讨论结束的去向");
  main.nextId = side.id;
  expect(discussionIssues(d)).toContain(end.title + "没有从入口可达的路线");
  witness.phrases[0].afterId = "missing";
  expect(() => normalizeProject(project)).toThrow("询问来源");
});

it("keeps local changes, row order and independent endings when sharing discussion text", () => {
  const { d, main, witness } = caseFile();
  const original = newReply("press"),
    variant = newReply("repeat"),
    evidence = newReply("evidence");
  const first = "我核对了值班室最后一扇门的门锁。".repeat(8);
  const last = "值班簿留在了门卫室的窗台上。".repeat(8);
  const make = (text) => Object.assign(line(), { text });
  original.rows = [first, "九点刚过。", last].map(make);
  variant.rows = [first, "当时已经十点。", last].map(make);
  evidence.rows = [first, "九点刚过。", last].map(make);
  evidence.evidence = "值班簿";
  witness.replies = [original, variant, evidence];
  const render = () => readableDiscussion(d, [], (r) => r.text);
  let md = render();
  expect(md.split(first)).toHaveLength(2);
  expect(md.split(last)).toHaveLength(2);
  expect(md).toContain("当时已经十点。");
  expect(md).toContain("出示「值班簿」");
  expect(md).toContain("读完 → 正常完成本议题");
  expect(md).toContain("沿用本场对白 1");
  // Identical printed words can be assigned to different speakers.
  evidence.rows.forEach((r) => {
    r.speakerId = "another-character";
  });
  md = render();
  expect(md.split(first)).toHaveLength(3);
  const only = newReply("after");
  only.rows = [make("结论")];
  main.replies.push(only);
  expect(render()).toMatch(
    /###### 议题公共脚本[\s\S]*公共结论[\s\S]*走默认接续/,
  );
});
