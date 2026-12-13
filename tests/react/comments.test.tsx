import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { Comments } from "../../src/ui/react/Comments.js";
import { state } from "../../src/state/store.js";
import { renderLive, seed } from "./harness.js";

afterEach(cleanup);

describe("Comments", () => {
  test("renders both roots and replies in order", () => {
    seed([{ id: "a", title: "T", status: "watched", comments: { S: "Root S", L: "Root L" },
      replies: [{ id: "r1", to: "S", by: "L", text: "Reply to S", at: "2026-11-01T10:00:00Z" }] }]);
    const { container } = renderLive(() => <Comments item={state.data!.items[0]!} canEdit={false} />);
    expect([...container.querySelectorAll(".comment-text")].map((n) => n.textContent)).toEqual(["Root S", "Reply to S", "Root L"]);
  });

  test("logged-in user can always add a top-level comment, even after having one", () => {
    seed([{ id: "a", title: "T", status: "watched", comments: { S: "Root S", L: "" },
      replies: [{ id: "c1", to: "a", by: "S", text: "Second", at: "2026-11-02T10:00:00Z" }] }], { token: "t", login: "x", person: "S" });
    renderLive(() => <Comments item={state.data!.items[0]!} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Написать комментарий…" }));
    expect(screen.getByRole("textbox", { name: "Ваш комментарий…" })).toBeTruthy();
  });

  test("uses the same bundled artwork on every platform and hides unused reactions", () => {
    seed([{ id: "a", title: "T", comments: { L: "Nice" }, reactions: { L: { S: ["heart"] } } }],
      { token: "t", login: "x", person: "S" });
    const { container } = renderLive(() => <Comments item={state.data!.items[0]!} canEdit />);
    expect(container.querySelectorAll(".reaction-emoji")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Люблю: 1" }).querySelector("img")?.getAttribute("src")).toBe("emoji/heart.webp");
    fireEvent.click(screen.getByRole("button", { name: "+ Реакция" }));
    expect(container.querySelectorAll("img.reaction-emoji")).toHaveLength(8);
  });

  test("top-level comments render after the person roots, each with its own replies", () => {
    seed([{ id: "a", title: "T", status: "watched", comments: { S: "Root S", L: "" },
      replies: [
        { id: "c1", to: "a", by: "S", text: "Top 1", at: "2026-11-02T10:00:00Z" },
        { id: "c2", to: "a", by: "L", text: "Top 2", at: "2026-11-03T10:00:00Z" },
        { id: "r1", to: "c1", by: "L", text: "Answer to top 1", at: "2026-11-04T10:00:00Z" }
      ] }]);
    const { container } = renderLive(() => <Comments item={state.data!.items[0]!} canEdit={false} />);
    expect([...container.querySelectorAll(".comment-text")].map((n) => n.textContent))
      .toEqual(["Root S", "Top 1", "Answer to top 1", "Top 2"]);
    expect(container.querySelectorAll(".reply-node.top-level").length).toBe(2);
  });
});
