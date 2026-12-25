import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { useEscape } from "./use-escape.ts";

function Panel({ onEscape }: { onEscape: () => void }) {
  useEscape(onEscape);
  return null;
}

describe("useEscape", () => {
  it("با دو پنلِ باز، هر Esc فقط آخرین پنلِ بازشده را می‌بندد", async () => {
    const user = userEvent.setup();
    const [first, second] = [vi.fn(), vi.fn()];
    const { rerender } = render(<Panel key="1" onEscape={first} />);
    rerender([<Panel key="1" onEscape={first} />, <Panel key="2" onEscape={second} />]);
    await user.keyboard("{Escape}");
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();

    rerender([<Panel key="1" onEscape={first} />]);
    await user.keyboard("{Escape}");
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });
});
