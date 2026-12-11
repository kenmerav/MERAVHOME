import { ambiguousFinish } from "./selectedFinish";

export type BoardFinalSelection = {
  roomId: string;
  label: string;
  category?: string | null;
  notes?: string | null;
  productUrl?: string | null;
  productName?: string | null;
};
export type BoardFinalFinding = {
  title: string;
  detail: string;
  action: "confirm" | "finish";
  searchTerm?: string;
};
const clean = (value?: string | null) => value?.trim() ?? "";
const norm = (value?: string | null) =>
  clean(value)
    .toLowerCase()
    .replace(/grey/g, "gray")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const blank = (v?: string | null) =>
  !clean(v) ||
  /^(?:tbd|n\/a|na|unknown|unspecified|not selected|none|default|as shown|see (?:photo|link))$/i.test(
    clean(v),
  );
const textureOnly =
  /^(?:matte|satin|polished|brushed|honed|glossy?|flat|textured|eggshell)(?: finish)?$/;
function materialName(item: BoardFinalSelection) {
  return [item.label, item.productName].filter(Boolean).join(" ");
}
function hasNamedFinish(value?: string | null) {
  return !blank(value) && !ambiguousFinish(value) && !textureOnly.test(norm(value));
}
function sameFinish(a: string, b: string) {
  const words = (s: string) =>
    norm(s)
      .replace(/\b(?:finish|color|colour)\b/g, "")
      .trim()
      .split(/\s+/)
      .sort()
      .join(" ");
  const aa = words(a),
    bb = words(b);
  return (
    aa === bb ||
    (new Set([aa, bb]).size === 2 &&
      [aa, bb].every((s) => s === "black flat" || s === "black matte"))
  );
}
export function boardFinalFinishFindings(args: {
  item: BoardFinalSelection;
  finish?: string | null;
  catalogFinish?: string | null;
  catalogUrl?: string | null;
  cachedPhotoMismatch?: boolean;
}): BoardFinalFinding[] {
  const { item, finish, catalogFinish, catalogUrl, cachedPhotoMismatch } = args;
  if (!clean(item.productUrl) && !clean(item.productName)) return [];
  const name = materialName(item);
  const eligible =
    /tile|flooring|lighting|plumbing|hardware|countertop|paint|wallcovering|wallpaper|accessor|furniture|fabric|cabinet|appliance|decor/i.test(
      item.category ?? "",
    ) ||
    /\b(?:tile|sconce|faucet|shower|toilet|hook|bar|pendant|chandelier|drain|mirror|paint|hardware|pull|knob|sink|bathtub|wallpaper|countertop)\b/i.test(
      name,
    );
  if (
    !eligible ||
    /\b(?:rough[ -]?in|mounting block|light bulb|led driver|installation kit)\b/i.test(name)
  )
    return [];
  const findings: BoardFinalFinding[] = [];
  if (!hasNamedFinish(finish)) {
    findings.push({
      title: "Color / finish not confirmed",
      detail:
        "Enter the exact color or finish. A photo, placeholder, or sheen alone isn’t a finish selection.",
      action: "finish",
    });
  } else if (
    item.productUrl &&
    item.productUrl === catalogUrl &&
    hasNamedFinish(catalogFinish) &&
    !sameFinish(clean(finish), clean(catalogFinish))
  ) {
    findings.push({
      title: "Possible finish mismatch",
      detail: `Board: ${clean(finish)}. Linked catalog record: ${clean(catalogFinish)}. Check the exact vendor variant before sending.`,
      action: "finish",
    });
  }
  if (cachedPhotoMismatch)
    findings.push({
      title: "Possible photo / finish mismatch",
      detail:
        "The existing Materials finish check flagged this exact image and finish. Compare the photo with the selected vendor variant.",
      action: "finish",
    });
  return findings;
}
const showerTrim =
  /\bshower\b.*\b(?:trim|set|system|faucet|package|kit)\b|\b(?:trim|faucet)\b.*\bshower\b/i;
const showerValve =
  /\b(?:shower|mixing|thermostatic|pressure[ -]balanc\w*)\b.*\b(?:valve|rough[ -]?in)\b|\b(?:valve|rough[ -]?in)\b.*\b(?:shower|mixing)\b/i;
const wallFaucet =
  /\bwall[ -]?(?:mount\w*|hung)\b.*\b(?:faucet|filler)\b|\b(?:faucet|filler)\b.*\bwall[ -]?mount\w*\b/i;
const toilet = /\b(?:toilet|water closet|watercloset|wc)\b/i;
const toiletSeat = /\btoilet\s+seat\b/i;
const tp = /\b(?:toilet\s+(?:paper|roll|tissue)\s+holder|tissue holder|tp holder)\b/i;
const hook = /\b(?:robe|towel|hand[ -]?towel)\s+hooks?\b/i;
const showerDrain = /\b(?:shower\s+drain|linear\s+drain|tile[ -]?in\s+drain|shower\s+waste)\b/i;
const sinkWaste = /\b(?:sink|lavatory|lav|basin|pop[ -]?up)\s+(?:drain|waste)\b/i;
const tubWaste =
  /\b(?:tub|bathtub|bath)\s+(?:drain|waste|overflow)\b|\bwaste\s*(?:and|&)\s*overflow\b/i;
const tubBody = /\b(?:bathtub|soaking tub|freestanding tub|tub)\b/i;
const lampFixture =
  /\b(?:sconce|pendant|chandelier|flush mount|picture light|lamp|vanity light)\b/i;
const bulb = /\b(?:light\s*bulbs?|bulbs?|lamping)\b/i;
const explicitlyIncluded = /\b(?:included|includes|integrated|built[ -]?in)\b/i;
export function boardCompanionFindings(
  item: BoardFinalSelection,
  inventory: BoardFinalSelection[],
): BoardFinalFinding[] {
  if (!item.roomId || (!clean(item.productUrl) && !clean(item.productName))) return [];
  const name = materialName(item);
  const notes = clean(item.notes);
  const room = inventory.filter((x) => x.roomId === item.roomId);
  const out: BoardFinalFinding[] = [];
  const has = (p: RegExp) => room.some((x) => p.test(materialName(x)));
  const add = (searchTerm: string, title: string, detail: string) =>
    out.push({ searchTerm, title, detail, action: "confirm" });
  const coverage = (p: RegExp) =>
    [notes, name].some(
      (v) =>
        explicitlyIncluded.test(v) &&
        p.test(v) &&
        !/\b(?:not included|sold separately|does not include)\b/i.test(v),
    );
  if (showerTrim.test(name) && !showerValve.test(name)) {
    if (!has(showerValve) && !coverage(/\b(?:valve|rough[ -]?in)\b/i))
      add(
        "valve",
        "Check shower rough-in valve",
        "No separate shower valve is listed for this room. Verify what the trim includes and confirm the compatible valve model.",
      );
    if (!has(showerDrain) && !coverage(showerDrain))
      add(
        "drain",
        "Check shower drain assembly",
        "Verify drain type, body, outlet and finish with the installer before selecting the exact assembly.",
      );
    if (!has(hook))
      add(
        "hook",
        "Check towel hooks",
        "Confirm whether the shower needs a towel or robe hook and where it goes.",
      );
    if (
      !room.some(
        (x) =>
          toilet.test(materialName(x)) &&
          !tp.test(materialName(x)) &&
          !toiletSeat.test(materialName(x)) &&
          !/\b(?:flange|gasket|supply|tank lever)\b/i.test(materialName(x)),
      )
    )
      add(
        "toilet",
        "Check whether a toilet is needed",
        "No toilet selection is listed with this shower. Confirm whether this room includes a toilet before adding one.",
      );
  }
  if (
    wallFaucet.test(name) &&
    !/\bshower\b/i.test(name) &&
    !has(/\b(?:faucet|filler|wall[ -]?mount)\b.*\b(?:rough[ -]?in|valve)\b/i) &&
    !coverage(/\b(?:valve|rough[ -]?in)\b/i)
  )
    add(
      "rough-in",
      "Check wall-mount rough-in",
      "Verify the matching faucet or filler valve and the mounting location against the fixture.",
    );
  if (
    toilet.test(name) &&
    !tp.test(name) &&
    !toiletSeat.test(name) &&
    !/\b(?:flange|gasket|supply|rough[ -]?in|tank lever)\b/i.test(name)
  ) {
    if (!has(toiletSeat) && !coverage(/\bseat\b/i))
      add(
        "toilet seat",
        "Check compatible toilet seat",
        "Confirm that a seat is included or select one that matches the exact toilet model.",
      );
    if (!has(tp))
      add("paper holder","Check toilet paper holder", "Confirm the holder, finish and mounting location.");
  }
  if (
    /\b(?:sink|lavatory|basin)\b/i.test(name) &&
    !/\b(?:faucet|drain|waste|strainer|hardware|cabinet|accessor\w*)\b/i.test(name) &&
    !has(sinkWaste) &&
    !coverage(/\b(?:drain|waste)\b/i)
  )
    add(
      "drain",
      "Check sink drain / waste",
      "Confirm the drain that matches the sink’s outlet and overflow configuration.",
    );
  if (
    tubBody.test(name) &&
    !/\b(?:drain|waste|overflow|filler|faucet|trim|spout|shower)\b/i.test(name) &&
    !has(tubWaste) &&
    !coverage(/\b(?:drain|waste|overflow)\b/i)
  )
    add(
      "overflow",
      "Check tub waste / overflow",
      "Confirm whether the tub includes the waste and overflow kit or needs a matching kit.",
    );
  if (
    lampFixture.test(name) &&
    !bulb.test(name) &&
    !/\bintegrated (?:led|light)|\bbulbs? included\b/i.test([name, notes].join(" ")) &&
    !has(bulb)
  )
    add(
      "bulb",
      "Check bulbs or integrated LED",
      "Confirm if a separate bulb is needed, then verify base, count and dimmer compatibility.",
    );
  return out;
}
