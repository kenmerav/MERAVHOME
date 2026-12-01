import { createHash } from "node:crypto";
import { selectionItemsForRoom, classifyBoardGroup } from "./selectionChecklist";
import {
  createDefaultRoomDesignWorkflowState,
  mergeExtensionProductIntoRoomDesignWorkflow,
  roomDesignDefaultQuantityUnit,
  type RoomDesignSelection,
} from "./roomDesignWorkflow";
import { extensionBoardPageRoom, type ExtensionImportLayer } from "./extensionRoomBoardImport";
import type { ExtensionBoardPage, ExtensionBoardState } from "./extensionBoardState";
import type { ExtensionPurchaseDetails } from "./extensionSelectionReview";
import { roomDetailValue } from "./roomDesignDetails";
import { roomDesignTileFields } from "./roomDesignTile";

type Room = { id: string; name: string };
type ItemDefinition = { key: string; label: string };
type Product = Parameters<typeof mergeExtensionProductIntoRoomDesignWorkflow>[0]["product"];
type LegacyLayer = ExtensionImportLayer & {
  designAccuracySourceId?: string;
  extensionRoomSelection?: {
    roomId: string;
    key: string;
    label: string;
    reviewed?: boolean;
    reviewRevision?: string;
    manufacturer?: string;
    purchase?: ExtensionPurchaseDetails;
  };
};
type Board = ExtensionBoardState<LegacyLayer>;
type Page = ExtensionBoardPage<LegacyLayer>;
type Scope = { board: Board; room: Room; rooms: Room[] };
const CUSTOM_PREFIX = "custom:";
const normalized = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const cleanLabel = (value: unknown) => {
  if (typeof value !== "string") return "";
  const label = value.replace(/\s+/g, " ").trim();
  return label.length > 0 && label.length <= 80 && !/[\u0000-\u001f\u007f]/.test(label)
    ? label : "";
};
const customKey = (label: string) => `${CUSTOM_PREFIX}${Buffer.from(label).toString("base64url")}`;

function customDefinition(key: string): ItemDefinition | undefined {
  if (typeof key !== "string" || !key.startsWith(CUSTOM_PREFIX) || key.length > 500) return undefined;
  const label = cleanLabel(Buffer.from(key.slice(CUSTOM_PREFIX.length), "base64url").toString("utf8"));
  return label && customKey(label) === key ? { key, label } : undefined;
}

function roomPage(page: Page, scope: Scope) {
  return extensionBoardPageRoom(page, scope.rooms)?.id === scope.room.id;
}

function definitions(scope: Scope) {
  const items = selectionItemsForRoom(scope.room.name);
  const labels = new Set(items.map((item) => normalized(item.label)));
  for (const page of scope.board.pages) {
    for (const layer of page.elements) {
      const marker = layer.extensionRoomSelection;
      const belongs = marker?.roomId === scope.room.id ||
        (roomPage(page, scope) && (!layer.materialRoomId || layer.materialRoomId === scope.room.id));
      if (!belongs || layer.type !== "image") continue;
      const label = cleanLabel(marker?.roomId === scope.room.id ? marker.label : layer.label);
      if (!label || labels.has(normalized(label))) continue;
      const definition = marker?.roomId === scope.room.id && customDefinition(marker.key);
      items.push(definition || { key: customKey(label), label });
      labels.add(normalized(label));
    }
  }
  return items;
}

function itemState(scope: Scope, definition: ItemDefinition) {
  const matches = scope.board.pages.flatMap((page) => page.elements.flatMap((layer) => {
    if (layer.type !== "image") return [];
    const marker = layer.extensionRoomSelection;
    const marked = marker?.roomId === scope.room.id && marker.key === definition.key;
    const assignedToRoom = roomPage(page, scope) || layer.materialRoomId === scope.room.id;
    const named = !marker && assignedToRoom &&
      [layer.label, layer.materialCategory].some((value) =>
        typeof value === "string" && normalized(value) === normalized(definition.label),
      );
    return marked || named ? [{ page, layer }] : [];
  }));
  const match = matches.length === 1 ? matches[0] : undefined;
  let blockedReason = "";
  if (matches.length > 1) {
    blockedReason = `More than one ${definition.label} is on this room’s boards. Choose a separate item name or review the existing items in Studio.`;
  } else if (match && (!roomPage(match.page, scope) ||
    (match.layer.materialRoomId && match.layer.materialRoomId !== scope.room.id))) {
    blockedReason = "This item’s board page or room assignment changed. Review its room in Studio before replacing it.";
  } else if (match?.layer.designAccuracySourceId) {
    blockedReason = "Review this versioned selection in Studio before replacing it.";
  } else if (match && (match.page.hidden === true || match.page.roomApprovalStatus === "declined")) {
    blockedReason = "This item is on a hidden or declined board page. Review that page in Studio before replacing it.";
  }
  const revision = createHash("sha256").update(JSON.stringify([
    scope.room.id, scope.room.name, definition,
    matches.map(({ page, layer }) => [page.id, page.roomId, page.title, page.hidden,
      page.roomApprovalStatus, layer]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  ])).digest("hex");
  return { definition, matches, match, revision, blockedReason };
}

function publicItem(state: ReturnType<typeof itemState>) {
  const layer = state.match?.layer;
  return {
    id: state.definition.key,
    label: state.definition.label,
    revision: state.revision,
    filled: state.matches.length > 0,
    productName: layer?.productName || (layer ? layer.label : "") || "",
    quantity: layer?.materialQuantityTbd ? null : layer?.materialQuantity ?? null,
    quantityUnit: layer?.materialQuantityUnit || roomDesignDefaultQuantityUnit(state.definition.label),
    reviewed: layer?.extensionRoomSelection?.reviewed === true &&
      layer.extensionRoomSelection.reviewRevision === reviewRevision(layer),
    wastePercent: layer?.materialWastePercent,
    installationLocation: roomDetailValue(layer?.notes, "Installation location / reference"),
    ...(layer?.notes ? { tile: {
      ...roomDesignTileFields(layer.notes),
      groutProduct: roomDetailValue(layer.notes, "Grout product"),
      suitability: roomDetailValue(layer.notes, "Manufacturer-listed tile use"),
      installationNotes: roomDetailValue(layer.notes, "Installation notes"),
      sample: roomDetailValue(layer.notes, "Tile sample / lot"),
    } } : {}),
    ...(state.blockedReason ? { blockedReason: state.blockedReason } : {}),
  };
}

function reviewRevision(layer: LegacyLayer) {
  return createHash("sha256").update(JSON.stringify([
    layer.productId, layer.productName, layer.link, layer.vendor, layer.sku,
    layer.materialFinish, layer.materialDimensions, layer.materialQuantity,
    layer.materialQuantityTbd, layer.materialQuantityUnit, layer.materialWastePercent,
    layer.notes, layer.extensionRoomSelection?.purchase,
  ])).digest("hex");
}

export function legacyExtensionRoomItems(scope: Scope) {
  return definitions(scope).map((definition) => publicItem(itemState(scope, definition)));
}

export function legacyExtensionCustomItem(scope: Scope, value: string) {
  const label = cleanLabel(value);
  if (!label) throw new Error("Enter an item name between 1 and 80 characters.");
  const existing = definitions(scope).find((item) => normalized(item.label) === normalized(label));
  const definition = existing || { key: customKey(label), label };
  return { item: publicItem(itemState(scope, definition)), added: !existing };
}

export class LegacyExtensionSelectionConflict extends Error {}

export function verifyLegacyExtensionItem(scope: Scope, itemKey: string, revision: string) {
  const definition = definitions(scope).find((item) => item.key === itemKey) || customDefinition(itemKey);
  if (!definition) throw new Error("That item is no longer available for this room.");
  const state = itemState(scope, definition);
  if (state.blockedReason) throw new LegacyExtensionSelectionConflict(state.blockedReason);
  if (!revision || revision !== state.revision) {
    throw new LegacyExtensionSelectionConflict("This item changed in Studio. Reopen the extension and review the latest selection.");
  }
  return state;
}

export function placeLegacyExtensionSelection({
  board, room, rooms, itemKey, itemRevision, product, layer, placement,
}: Scope & {
  itemKey: string;
  itemRevision: string;
  product: Product;
  layer: Omit<ExtensionImportLayer, "id" | "x" | "y" | "zIndex">;
  placement: (elements: ExtensionImportLayer[]) => { x: number; y: number };
}) {
  const scope = { board, room, rooms };
  const target = verifyLegacyExtensionItem(scope, itemKey, itemRevision);
  const existing = target.match?.layer;
  const definition = target.definition;
  let page = target.match?.page;
  if (!page) {
    const roomPages = board.pages.filter((candidate) => roomPage(candidate, scope));
    const usable = roomPages.filter((candidate) => candidate.hidden !== true && candidate.roomApprovalStatus !== "declined");
    if (roomPages.length && !usable.length) {
      throw new LegacyExtensionSelectionConflict("This room’s board pages are hidden or declined. Review the room’s boards in Studio first.");
    }
    page = usable.find((candidate) => candidate.id === board.selectedPageId) || usable[0];
    if (!page) {
      const pageId = `extension-room-board:${room.id}`;
      if (board.pages.some((candidate) => candidate.id === pageId)) {
        throw new LegacyExtensionSelectionConflict("This room’s board page was reassigned. Review its room in Studio first.");
      }
      page = { id: pageId, title: room.name, roomId: room.id, elements: [], presentationVisible: false };
      board = { ...board, pages: [...board.pages, page] };
    }
  }

  // Reuse the existing product-review rules without creating or enrolling a
  // Room Design workflow. The board remains the legacy project's source.
  const workflow = createDefaultRoomDesignWorkflowState(room.name);
  const group = classifyBoardGroup(definition.label);
  workflow.links = [{ id: definition.key, category: definition.label, group,
    url: existing?.link || "", notes: existing?.notes || "", quantity: existing?.materialQuantity ?? null }];
  workflow.selections = existing ? [{
    id: `link-${definition.key}`, category: definition.label,
    productName: existing.productName || existing.label || definition.label,
    productId: existing.productId, vendor: existing.vendor || "", manufacturer: existing.extensionRoomSelection?.manufacturer,
    finish: existing.materialFinish || existing.finish || "", source: "Product link", state: "selected", swatch: "#E8E4DC",
    url: existing.link, imageUrl: existing.src, originalImageUrl: existing.originalSrc, group,
    quantity: existing.materialQuantityTbd ? null : existing.materialQuantity,
    quantityUnit: existing.materialQuantityUnit, wastePercent: existing.materialWastePercent,
    notes: existing.notes, price: existing.price || undefined, sku: existing.sku || undefined,
    dimensions: existing.materialDimensions || undefined,
    extensionPurchase: existing.extensionRoomSelection?.purchase,
  } satisfies RoomDesignSelection] : [];
  const merged = mergeExtensionProductIntoRoomDesignWorkflow({ state: workflow, itemKey, product });
  const selection = merged.selection;
  const sameProduct = Boolean(existing?.productId && existing.productId === product.id);
  const element: LegacyLayer = {
    ...existing, ...layer, ...placement(page.elements),
    id: existing?.id || `extension-room:${room.id}:${itemKey}`,
    ...(existing ? { x: existing.x, y: existing.y, width: existing.width, height: existing.height } : {}),
    zIndex: existing?.zIndex ?? Math.max(0, ...page.elements.map((item) => item.zIndex ?? 0)) + 1,
    label: sameProduct ? existing?.label || definition.label : definition.label,
    productName: selection.productName, vendor: selection.vendor, price: selection.price || null,
    finish: selection.finish === "Finish needs review" ? null : selection.finish,
    sku: selection.sku || null, notes: selection.notes || "", visible: existing?.visible ?? true,
    materialRoomId: room.id,
    materialCategory: sameProduct && existing?.materialCategory ? existing.materialCategory : layer.materialCategory || definition.label,
    materialQuantity: selection.quantity ?? null, materialQuantityTbd: selection.quantity == null,
    materialQuantityUnit: selection.quantityUnit, materialWastePercent: selection.wastePercent,
    materialFinish: selection.finish === "Finish needs review" ? null : selection.finish,
    materialDimensions: selection.dimensions || null,
    extensionRoomSelection: { roomId: room.id, key: itemKey, label: definition.label,
      reviewed: selection.state === "locked", manufacturer: selection.manufacturer, purchase: selection.extensionPurchase },
    ...(sameProduct && (existing?.originalSrc || existing?.src) ? {
      src: existing.src, originalSrc: existing.originalSrc,
      backgroundRemovedUrl: existing.backgroundRemovedUrl,
      autoRemoveBackground: existing.autoRemoveBackground,
      backgroundRemovalStatus: existing.backgroundRemovalStatus,
    } : {}),
  };
  element.extensionRoomSelection!.reviewRevision = reviewRevision(element);
  const savedPage = page;
  return {
    board: { ...board, pages: board.pages.map((candidate) => candidate.id === savedPage.id
      ? { ...candidate, roomId: room.id, elements: existing
        ? candidate.elements.map((item) => item.id === existing.id ? element : item)
        : [...candidate.elements, element] }
      : candidate) },
    page: savedPage, layerId: element.id, selection, replaced: Boolean(existing), issues: merged.issues,
  };
}
