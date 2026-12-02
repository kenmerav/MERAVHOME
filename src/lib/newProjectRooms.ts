import { templateForRoomName } from "./roomTemplates";
import { buildClientProductName } from "./clientProductName";
import { newMaterialQuantityDefaults } from "./materialQuantityDefaults";

// Presentation sequence drawn from the recent residential boards. Within each group
// keep the designer's selection order, including for custom room names.
const roomGroups = [
  /materials throughout|whole home|whole house/,
  /appliance/,
  /foyer|entry/,
  /kitchen/,
  /nook|breakfast/,
  /pantry|scullery|root cellar/,
  /dining/,
  /living|great room|family room/,
  /office|study|den\b|work station/,
  /wet bar|^bar$|lounge/,
  /powder/,
  /primary|master/,
  /bedroom|bathroom|\bbath\b/,
  /laundry|mudroom/,
  /gym|bonus|flex|playroom|theat[er]+/,
];

function boardRank(name: string) {
  const key = name.toLowerCase();
  if (/casita|guest house/.test(key)) return roomGroups.length + 1;
  if (/patio|outdoor|garage/.test(key)) return roomGroups.length + 2;
  if (/primary|master/.test(key)) {
    const suite = roomGroups.findIndex(group => group.test("primary"));
    return suite + (/closet/.test(key) ? 0.2 : /bath/.test(key) ? 0.1 : 0);
  }
  const rank = roomGroups.findIndex(group => group.test(key));
  return rank < 0 ? roomGroups.length : rank;
}

export function newProjectRooms(names: string[], seedMaterials: boolean) {
  return names.map((name, sort_order) => ({
    name,
    sort_order,
    items: seedMaterials ? templateForRoomName(name).map(item => ({
      item_label: item.label,
      client_product_name: buildClientProductName(name, item.label),
      category: item.category,
      quantity_tbd: newMaterialQuantityDefaults(item.category, null).quantity_tbd ?? false,
    })) : [],
  })).sort((a, b) => boardRank(a.name) - boardRank(b.name));
}
