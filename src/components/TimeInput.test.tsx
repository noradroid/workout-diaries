import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TimeInput } from "./TimeInput";

const parts = () => ["hours", "minutes", "seconds"].map((p) => (screen.getByLabelText(`time ${p}`) as HTMLInputElement).value);

describe("TimeInput", () => {
  it.each([
    [3900, ["1", "05", "00"]],
    [4960, ["1", "22", "40"]],
    [1530, ["", "25", "30"]],
    [65, ["", "1", "05"]],
  ])("shows %i s as %j", (sec, want) => {
    render(<TimeInput label="time" value={sec} onChange={() => {}} />);
    expect(parts()).toEqual(want);
  });

});
