import { describe, expect, it } from "vitest";
import { newProjectRooms } from "../src/lib/newProjectRooms";

describe("initial design-board page order", () => {
  it("groups selected rooms for presentation while preserving the project's room order", () => {
    const selected = ["Casita Kitchen", "Primary Bathroom", "Living Room", "Kitchen",
      "Materials Throughout", "Primary Bedroom", "Foyer", "Appliance Package"];
    const rooms = newProjectRooms(selected, false);
    expect(rooms.map(room => room.name)).toEqual(["Materials Throughout", "Appliance Package",
      "Foyer", "Kitchen", "Living Room", "Primary Bedroom", "Primary Bathroom", "Casita Kitchen"]);
    for (const room of rooms) expect(selected[room.sort_order]).toBe(room.name);
  });

  it("keeps custom room titles and their relative order", () => {
    expect(newProjectRooms(["Ceramics Studio", "Guest Bedroom", "Library"], false)
      .map(room => room.name)).toEqual(["Guest Bedroom", "Ceramics Studio", "Library"]);
  });

  it("seeds the existing material checklist only in the legacy workflow", () => {
    expect(newProjectRooms(["Kitchen"], true)[0].items.map(item => item.item_label)).toContain("Sink");
    expect(newProjectRooms(["Kitchen"], false)[0].items).toEqual([]);
  });
});
