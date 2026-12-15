import "./hostSurfaceBootstrap";
import { assert } from "chai";
import type { WorkflowTestApi } from "../src/modules/contextPanel/workflowTestTypes";
import type { AgentRunEventRecord } from "../src/agent/types";

describe("workflow: Codex answer visibility", function () {
  this.timeout(90000);
  it("keeps the live fallback and shows one completed answer with activity expanded", async () => {
    const workflow = (Zotero as any).LLMForZotero.api
      .workflowTest as WorkflowTestApi;
    const parent = new Zotero.Item("journalArticle");
    parent.libraryID = Zotero.Libraries.userLibraryID;
    parent.setField("title", "Codex activity test");
    await parent.saveTx();
    const text =
      "Unique terminal answer\n\n" +
      "A repeated paragraph with $x^2$.\n\n".repeat(120) +
      "Last line.";
    const events: AgentRunEventRecord[] = [
      {
        runId: "visibility",
        seq: 1,
        eventType: "codex_progress",
        createdAt: 1,
        payload: {
          type: "codex_progress",
          text: "Reading references",
          itemId: "comment",
        },
      },
      {
        runId: "visibility",
        seq: 2,
        eventType: "codex_progress",
        createdAt: 2,
        payload: { type: "codex_progress", text, itemId: "answer" },
      },
      {
        runId: "visibility",
        seq: 3,
        eventType: "final",
        createdAt: 3,
        payload: { type: "final", text },
      },
    ];
    try {
      await workflow.openStandaloneForItem(parent.id);
      const doc = ((Zotero as any).LLMForZotero.data.standaloneWindow as Window)
        .document;
      for (const state of [
        "stream",
        "empty",
        "partial",
        "complete",
        "replay",
      ]) {
        const complete = state === "complete" || state === "replay";
        await workflow.seedStandaloneConversation([
          { role: "user", text: "Read" },
          {
            role: "assistant",
            text: complete ? text : state === "partial" ? "Partial reply" : "",
            streaming: state === "stream",
            runMode: "agent",
            modelProviderLabel: "Codex",
            pendingAgentTraceEvents:
              state === "stream"
                ? events.slice(0, 2)
                : JSON.parse(JSON.stringify(events)),
          },
        ]);
        const details = doc.querySelector<HTMLDetailsElement>(
          ".llm-agent-activity-details",
        )!;
        assert.exists(details, state);
        details.open = true;
        const activity = details.textContent!;
        assert.include(activity, "Reading references", state);
        const answer =
          doc.querySelector(".llm-assistant-answer")?.textContent || "";
        const visible = complete ? answer : activity;
        assert.include(visible, "Unique terminal answer", state);
        assert.include(visible, "Last line.", state);
        assert.lengthOf(
          visible.match(/A repeated paragraph/g) || [],
          120,
          state,
        );
        if (complete) {
          assert.notInclude(activity, "Unique terminal answer", state);
          assert.include(activity, "Response ready", state);
        }
      }
    } finally {
      await workflow.closeStandalone();
      await parent.eraseTx();
    }
  });
});
