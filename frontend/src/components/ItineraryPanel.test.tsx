import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ItineraryPanel } from "./ItineraryPanel";
import { getPoiCandidates } from "../api";
import { sampleIntake, sampleItinerary } from "../test/fixtures";

vi.mock("../api", () => ({
  getPoiCandidates: vi.fn(),
}));

const mockedCandidates = vi.mocked(getPoiCandidates);

describe("ItineraryPanel", () => {
  beforeEach(() => {
    mockedCandidates.mockResolvedValue([
      {
        amap_id: "demo-candidate",
        name: "成都博物馆",
        address: "成都市青羊区小河街1号",
        lng: 104.067,
        lat: 30.657,
        category: "museum",
        distance_m: 1200,
      },
    ]);
  });

  it("renders itinerary, budget and switches days", async () => {
    const user = userEvent.setup();
    render(<ItineraryPanel tripId="trip-1" plan={sampleItinerary} intake={sampleIntake} editable />);

    expect(screen.getByText(sampleItinerary.title)).toBeInTheDocument();
    expect(screen.getByText("¥3,180")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "武侯祠" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "陈麻婆豆腐" })).toBeInTheDocument();
    expect(screen.getByText("多云 8–15℃")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /12月2日/ }));
    expect(screen.getByRole("heading", { name: "成都博物馆" })).toBeInTheDocument();
    expect(screen.queryByText("武侯祠")).not.toBeInTheDocument();
  });

  it("emits remove, move and replace operations", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <ItineraryPanel
        tripId="trip-1"
        plan={sampleItinerary}
        intake={sampleIntake}
        editable
        onEdit={onEdit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "删除武侯祠" }));
    expect(onEdit).toHaveBeenCalledWith([{ op: "remove_item", item_id: "item-a" }]);

    await user.selectOptions(screen.getByLabelText("移动武侯祠到其他天"), "2");
    expect(onEdit).toHaveBeenCalledWith([
      { op: "move_item", item_id: "item-a", to_day_index: 2, position: 999 },
    ]);

    await user.click(screen.getAllByRole("button", { name: "换一个" })[0]);
    expect(await screen.findByText("换一个地点")).toBeInTheDocument();
    expect(await screen.findByText("成都博物馆")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /成都博物馆/ }));
    await waitFor(() => {
      expect(onEdit).toHaveBeenCalledWith([
        expect.objectContaining({ op: "replace_item", item_id: "item-a" }),
      ]);
    });
  });

  it("calls undo and share actions", async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    const onShare = vi.fn();
    render(
      <ItineraryPanel
        plan={sampleItinerary}
        intake={sampleIntake}
        editable
        onUndo={onUndo}
        onShare={onShare}
      />,
    );

    await user.click(screen.getByRole("button", { name: /撤销/ }));
    await user.click(screen.getByRole("button", { name: /分享/ }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it("hides editing controls in read-only mode", () => {
    render(<ItineraryPanel plan={sampleItinerary} editable={false} />);
    expect(screen.queryByRole("button", { name: "换一个" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /撤销/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /删除武侯祠/ })).not.toBeInTheDocument();
  });
});



