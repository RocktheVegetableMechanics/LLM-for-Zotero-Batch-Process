import "./hostSurfaceBootstrap";
import { assert } from "chai";
import type { WorkflowTestApi } from "../src/modules/contextPanel/workflowTestTypes";

describe("workflow: paper batch controls", function () {
  this.timeout(60000);
  it("restores edited prompts and distinguishes paused, stopped and empty queues", async () => {
    const api = (Zotero as any).LLMForZotero.api
      .workflowTest as WorkflowTestApi;
    const parent = new Zotero.Item("journalArticle");
    parent.libraryID = Zotero.Libraries.userLibraryID;
    parent.setField("title", "Queue workflow");
    await parent.saveTx();
    const main = Zotero.getMainWindow();
    const panel = () =>
      main.document.querySelector<HTMLElement>('[aria-label="批量论文队列"]');
    const button = (root: ParentNode, label: string) => {
      const el = Array.from(
        root.querySelectorAll<HTMLButtonElement>("button"),
      ).find((b) => b.textContent === label);
      assert.exists(el, label);
      return el!;
    };
    const waitFor = async (predicate: () => boolean, label: string) => {
      for (let i = 0; i < 160; i++) {
        if (predicate()) return;
        await Zotero.Promise.delay(50);
      }
      assert.fail(label);
    };
    try {
      await api.openStandaloneForItem(parent.id);
      await api.clickStandaloneTab("paper");
      const doc = ((Zotero as any).LLMForZotero.data.standaloneWindow as Window)
        .document;
      const open = async () => {
        button(doc, "加入批量队列").click();
        await waitFor(
          () =>
            Boolean(
              panel()?.querySelector("li") &&
              panel()!.querySelectorAll('[aria-label="提示词模板"] option')
                .length > 1,
            ),
          "open queue",
        );
        return panel()!;
      };
      const first = await open();
      await open();
      assert.lengthOf(first.querySelectorAll("li"), 1);
      assert.include(first.textContent!, "跳过 1 篇");
      const presets = first.querySelector<HTMLSelectElement>(
        '[aria-label="提示词模板"]',
      )!;
      const prompt = first.querySelector("textarea")!;
      presets.selectedIndex = 1;
      presets.dispatchEvent(new main.Event("change"));
      assert.isNotEmpty(prompt.value);
      prompt.value = "Edited batch test";
      prompt.dispatchEvent(new main.Event("input"));
      prompt.dispatchEvent(new main.Event("change"));
      assert.equal(presets.value, "");
      button(first, "收起").click();
      assert.isTrue(prompt.hidden);
      button(first, "展开队列").click();
      assert.isFalse(prompt.hidden);
      button(first, "关闭").click();
      await waitFor(() => !panel(), "closed");
      const second = await open();
      assert.equal(
        second.querySelector("textarea")!.value,
        "Edited batch test",
      );
      assert.equal(
        second.querySelector<HTMLSelectElement>('[aria-label="提示词模板"]')!
          .value,
        "",
      );
      assert.include(second.textContent!, "已暂停");
      button(second, "停止当前及后续").click();
      assert.include(second.textContent!, "已停止 1");
      assert.isTrue(button(second, "开始 / 继续").disabled);
      button(second, "重新排队").click();
      assert.isFalse(button(second, "开始 / 继续").disabled);
      button(second, "移出队列").click();
      assert.lengthOf(second.querySelectorAll("li"), 0);
      button(second, "新建队列").click();
      assert.isTrue(button(second, "开始 / 继续").disabled);
    } finally {
      if (panel()) {
        button(panel()!, "关闭").click();
        await waitFor(() => !panel(), "cleaned up");
      }
      await api.closeStandalone();
      await parent.eraseTx();
    }
  });
});
