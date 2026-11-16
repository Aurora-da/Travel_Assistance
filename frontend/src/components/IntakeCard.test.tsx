import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntakeCard } from "./IntakeCard";
import type { TripIntake } from "../types";

const intake: TripIntake = {
  departure_city: "上海",
  destination: null,
  start_date: "2026-12-01",
  days: 4,
  travelers: 2,
  budget_level: "comfort",
  pace: "balanced",
  interests: ["美食", "人文"],
  notes: null,
};

function StatefulCard({ initial, onChange }: { initial: TripIntake; onChange: (patch: Partial<TripIntake>) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <IntakeCard
      intake={value}
      missingFields={value.destination ? [] : ["destination"]}
      maxDays={7}
      busy={false}
      onChange={(patch) => {
        setValue((current) => ({ ...current, ...patch }));
        onChange(patch);
      }}
      onSave={vi.fn()}
      onGenerate={vi.fn()}
    />
  );
}

describe("IntakeCard", () => {
  it("shows missing fields and emits intake patches", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulCard initial={intake} onChange={onChange} />);

    expect(screen.getByText("还缺：目的地")).toBeInTheDocument();
    await user.type(screen.getByLabelText("目的地"), "成都");
    expect(onChange).toHaveBeenCalledWith({ destination: "成" });
    expect(onChange).toHaveBeenLastCalledWith({ destination: "成都" });

    await user.selectOptions(screen.getByLabelText("天数"), "6");
    expect(onChange).toHaveBeenCalledWith({ days: 6 });
  });

  it("disables generation until destination and date are present", async () => {
    const user = userEvent.setup();
    const props = {
      intake,
      missingFields: ["destination"],
      maxDays: 7,
      busy: false,
      onChange: vi.fn(),
      onSave: vi.fn(),
      onGenerate: vi.fn(),
    };
    const { rerender } = render(<IntakeCard {...props} />);
    expect(screen.getByRole("button", { name: /生成行程/ })).toBeDisabled();

    rerender(<IntakeCard {...props} intake={{ ...intake, destination: "成都" }} missingFields={[]} />);
    expect(screen.getByText("信息完整")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: /生成行程/ });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(props.onGenerate).toHaveBeenCalledTimes(1);
  });

  it("saves info separately", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <IntakeCard
        intake={{ ...intake, destination: "成都" }}
        missingFields={[]}
        maxDays={7}
        busy={false}
        onChange={vi.fn()}
        onSave={onSave}
        onGenerate={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "仅更新信息" }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
