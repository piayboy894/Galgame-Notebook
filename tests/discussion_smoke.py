"""Author an investigation-to-discussion branch, then reopen and read the actual exports."""
from pathlib import Path
import json
import os
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    executable = os.environ.get("CHROMIUM_PATH") or ("/usr/bin/chromium" if Path("/usr/bin/chromium").exists() else None)
    browser = p.chromium.launch(executable_path=executable, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1360, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.environ.get("APP_URL", "http://127.0.0.1:1420"))
    page.locator("#file-input").set_input_files(str(ROOT / "examples/示例剧本.story.json"))
    page.locator('[data-act="open-chapter"][data-id="chapter_a1"]').click()
    page.locator('.stage-add[data-act="add-stage"]').click()
    page.locator("#st-title").fill("值班室的记录")
    page.locator("#st-kind").select_option("discussion")
    page.locator("#st-save").click()

    def action(name):
        page.locator(f'[data-act="{name}"]:visible').first.click()

    def save():
        page.locator("#discussion-save").click()

    def add_topic(title, branch=False):
        action("disc-topic-add")
        page.locator("#disc-title").fill(title)
        if branch:
            page.locator("#disc-insert").select_option("branch")
        save()

    def add_statement(name, text):
        action("disc-statement-add")
        page.locator("#disc-speaker").fill(name)
        save()
        page.get_by_role("textbox", name="证词短句 1").fill(text)

    def add_reply(trigger, evidence=None):
        action("disc-reply-add")
        page.get_by_role("menuitem", name=trigger, exact=True).click()
        if evidence:
            page.locator("#disc-evidence").fill(evidence)

    def add_line(text):
        page.locator('.discussion-thread [data-act="add-row"]').click()
        page.locator('.discussion-thread [data-row-field="text"]').last.fill(text)

    add_topic("是谁进了值班室")
    action("disc-statement-add")
    page.locator("#disc-speaker").fill("夜班员")
    page.locator("#disc-initial-phrases").fill("门从来没有开过。\n\n我站在值班室门外。")
    save()
    expect(page.get_by_role("textbox", name="证词短句 2")).to_have_value("我站在值班室门外。")
    add_reply("询问")
    save()
    common = "值班记录上写得很清楚，钥匙放回抽屉之前，我去走廊尽头核对了最后一扇门。"
    action("disc-bulk")
    page.locator("#bulk-text").fill(common + "\n我只看见过一把钥匙。")
    page.locator("#bulk-import").click()
    first_reply = page.locator("#discussion-reply").input_value()
    action("disc-repeat-write")
    expect(page.locator("#disc-copy-source")).to_have_value(first_reply)
    save()
    repeated = page.locator("#discussion-reply").input_value()
    lines = page.locator('.discussion-thread [data-row-field="text"]')
    expect(lines.first).to_have_value(common)
    lines.last.fill("我现在想起，还有一把铜钥匙。")
    page.locator("#discussion-reply").select_option(first_reply)
    expect(lines.last).to_have_value("我只看见过一把钥匙。")
    add_reply("出示有效证物", "门卡")
    page.locator("#disc-copy-source").select_option(first_reply)
    save()
    add_topic("检查备用通道", branch=True)
    add_statement("维修员", "我握着第二把钥匙。")
    add_reply("出示有效证物", "记录单")
    page.locator("#disc-exit [data-exit-mode]").select_option("finish")
    page.locator("#disc-exit [data-exit-result]").fill("通道已确认")
    save()
    first, other = page.locator("#discussion-topic option").evaluate_all("(options) => options.map(o => o.value)")
    page.locator("#discussion-topic").select_option(first)
    add_reply("出示有效证物", "备用钥匙")
    page.locator("#disc-exit [data-exit-mode]").select_option("goto")
    page.locator("#disc-exit [data-exit-topic]").select_option(other)
    page.locator(".discussion-conditions summary").click()
    page.locator("#disc-add-alt").click()
    page.locator("[data-exit-when]").fill("玩家选择交给巡查员")
    page.locator(".discussion-alt [data-exit-mode]").select_option("finish")
    page.locator(".discussion-alt [data-exit-result]").fill("移交")
    save()
    action("disc-phrase-add")
    page.get_by_role("textbox", name="证词短句 3").fill("也许我记错了。")
    page.locator('[data-act="disc-phrase-menu"]').last.click()
    page.get_by_role("menuitem", name="显现条件与演出").click()
    page.locator("#disc-after").select_option(index=1)
    save()
    action("disc-topic-scripts")
    add_reply("公共结论")
    save()
    add_line("正常路线在此收束。")

    action("disc-rehearse")
    page.locator("#walk-press").click()
    expect(page.locator("#discussion-walk")).to_contain_text("我只看见过一把钥匙。")
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk")).to_contain_text("也许我记错了。")
    page.locator("#walk-press").click()
    expect(page.locator("#discussion-walk")).to_contain_text("我现在想起，还有一把铜钥匙。")
    page.locator("#walk-continue").click()
    page.locator("#walk-object").click()
    expect(page.locator("#discussion-walk")).to_contain_text("错证")
    page.locator("#walk-continue").click()
    page.locator("#walk-evidence").select_option("门卡")
    page.locator("#walk-object").click()
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk")).to_contain_text("正常路线在此收束。")
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk h3")).to_have_text("讨论已结束")
    page.locator("#walk-start").click()
    page.locator("#walk-evidence").select_option("备用钥匙")
    page.locator("#walk-object").click()
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk h3")).to_contain_text("检查备用通道")
    page.locator("#walk-evidence").select_option("记录单")
    page.locator("#walk-object").click()
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk")).to_contain_text("交回主线 · 通道已确认")
    page.locator("#walk-start").click()
    page.locator("#walk-evidence").select_option("备用钥匙")
    page.locator("#walk-object").click()
    page.locator(".discussion-facts summary").click()
    page.get_by_label("玩家选择交给巡查员").check()
    page.locator("#walk-continue").click()
    expect(page.locator("#discussion-walk")).to_contain_text("交回主线 · 移交")
    page.locator("#modal-root .modal-foot [data-act='modal-close']").click()

    def export(menu_label):
        page.locator("#menu-btn").click()
        with page.expect_download() as received:
            page.get_by_role("menuitem", name=menu_label, exact=True).click()
        return received.value.path().read_text(encoding="utf-8")

    source = json.loads(export("下载源文件副本"))
    document = export("导出可读剧本")
    assert "值班室的记录 [推理讨论]" in document
    assert "直接转入议题 2 · 检查备用通道" in document
    assert "结果：移交" in document and "结果：通道已确认" in document
    assert "询问「发言 1」后" in document and document.count("正常路线在此收束。") == 1
    assert document.count(common) == 1 and "沿用本场对白 1" in document
    assert "我现在想起，还有一把铜钥匙。" in document and "我只看见过一把钥匙。" in document
    assert first not in document and other not in document
    page.locator("#menu-btn").click()
    page.get_by_role("menuitem", name="按范围导出可读剧本…", exact=True).click()
    selected_scope = page.locator("#markdown-scope").input_value()
    assert selected_scope.startswith("stage:")
    with page.expect_download() as case_only:
        page.locator("#markdown-scope-export").click()
    standalone = case_only.value.path().read_text(encoding="utf-8")
    assert standalone.startswith("# 值班室的记录 [推理讨论]\n") and "## 议题 1" in standalone and " [剧情]" not in standalone
    assert "备用钥匙" in standalone and "结果：移交" in standalone
    assert len(standalone.encode()) < len(document.encode())
    page.locator("#menu-btn").click()
    page.get_by_role("menuitem", name="按范围导出可读剧本…", exact=True).click()
    page.locator("#markdown-scope").select_option("chapter:chapter_a1")
    with page.expect_download() as scoped:
        page.locator("#markdown-scope-export").click()
    chapter = scoped.value.path().read_text(encoding="utf-8")
    assert "值班室的记录 [推理讨论]" in chapter and "结果：通道已确认" in chapter
    assert chapter.count("正常路线在此收束。") == 1
    assert source["version"] == 8
    stage = next(s for c in source["chapters"] for s in c["stages"] if s["kind"] == "discussion")
    assert stage["discussion"]["entryId"] == first
    # Fresh editor session, including narrow-screen controls.
    fresh = browser.new_page(viewport={"width": 790, "height": 700})
    fresh.on("pageerror", lambda error: errors.append(str(error)))
    fresh.goto(page.url)
    fresh.locator("#file-input").set_input_files({"name":"round-trip.story.json", "mimeType":"application/json", "buffer":json.dumps(source).encode()})
    fresh.locator('[data-act="open-chapter"][data-id="chapter_a1"]').click()
    fresh.locator(f'[data-act="open-stage"][data-id="{stage["id"]}"]').click()
    expect(fresh.locator("#discussion-part-picker")).to_be_visible()
    fresh.locator("#discussion-reply").select_option(repeated)
    expect(fresh.locator('.discussion-thread [data-row-field="text"]').last).to_have_value("我现在想起，还有一把铜钥匙。")
    fresh.locator("#discussion-topic").select_option(other)
    expect(fresh.locator('[data-phrase-text]')).to_have_value("我握着第二把钥匙。")
    fresh.locator('[data-act="read-stage"]').click()
    expect(fresh.get_by_role("dialog")).to_contain_text("结果：通道已确认")
    assert not errors, errors
    browser.close()
print("Discussion authoring, branching, reading, JSON round-trip and Markdown export passed.")
