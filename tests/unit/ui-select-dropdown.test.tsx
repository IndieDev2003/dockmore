// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

afterEach(() => {
  cleanup();
});

function ControlledSelect({ initial = "__all__" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <Select value={value} onValueChange={(v) => setValue(v ?? "")}>
      <SelectTrigger aria-label="Storage filter">
        <SelectValue placeholder="Choose storage" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">All Files (Indexed)</SelectItem>
        <SelectGroup>
          <SelectItem value="google_drive">Google Drive</SelectItem>
          <SelectItem value="wnam">Western North America (WNAM)</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

describe("shadcn/ui Select, DropdownMenu, and Button", () => {
  it("displays human-readable SelectItem labels in SelectValue and updates on selection", async () => {
    render(<ControlledSelect initial="__all__" />);
    const trigger = screen.getByRole("combobox", { name: "Storage filter" });
    expect(trigger.textContent).toContain("All Files (Indexed)");
    expect(trigger.textContent).not.toContain("__all__");

    fireEvent.click(trigger);
    const option = await screen.findByRole("option", { name: "Western North America (WNAM)" });
    // Base UI SelectItem commits mouse clicks only when pointerDown starts on the item.
    fireEvent.pointerDown(option);
    fireEvent.click(option);
    expect(trigger.textContent).toContain("Western North America (WNAM)");
    expect(trigger.textContent).not.toContain("wnam");
  });

  it("displays placeholder when Select value is empty", () => {
    render(<ControlledSelect initial="" />);
    const trigger = screen.getByRole("combobox", { name: "Storage filter" });
    expect(trigger.textContent).toContain("Choose storage");
  });

  it("opens DropdownMenu on click and invokes item handler", async () => {
    const onRename = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost">Actions</Button>} />
        <DropdownMenuContent>
          <DropdownMenuItem onClick={onRename}>Rename file</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    const item = await screen.findByRole("menuitem", { name: "Rename file" });
    fireEvent.click(item);
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it("renders Button with anchor render prop without Base UI nativeButton errors", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<Button render={<a href="/login">Sign in</a>} />);
      const link = screen.getByRole("link", { name: "Sign in" });
      expect(link.getAttribute("href")).toBe("/login");
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
