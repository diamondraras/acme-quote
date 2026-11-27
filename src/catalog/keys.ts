import { norm } from "../lib/normalize";

const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
export const materialClass = (m: string | null | undefined) =>
  !m ? "" : /inox|a2/i.test(m) ? "a2" : /poly/i.test(m) ? "polyester" : /vinyl/i.test(m) ? "vinylester" : /nylon/i.test(m) ? "nylon" : "zb";

/** Key shared by the same physical product across suppliers (labels differ, attributes don't). */
export function equivalenceKey(i: {
  subfamily: string; norm?: string | null; diameter?: number | null; length?: number | null; material?: string | null; label: string;
}): string {
  const sf = slug(i.subfamily);
  const d = i.diameter ?? "";
  const l = i.length ?? "";
  switch (i.subfamily) {
    case "Vis métaux": case "Écrous": case "Rondelles": case "Tiges filetées":
      return `${sf}|${slug(i.norm ?? "")}|d${d}|l${l}|${materialClass(i.material)}`;
    case "Vis bardage autoforeuses": case "Vis bois": case "Chevilles nylon":
      return `${sf}|d${d}|l${l}`;
    case "Forets métal": case "Forets béton":
      return `${sf}|d${d}`;
    case "Scellement chimique":
      return `${sf}|${materialClass(i.material)}`;
    default: {
      // Disques, Mastics, Mousses, Divers: labels are the same modulo case/accents
      const words = norm(i.label).replace(/[^a-z0-9,x-]+/g, " ").trim().replace(/\s+/g, "-");
      return `${sf}|${words}`;
    }
  }
}

/** Text indexed for the semantic / trigram search (label + attributes + synonyms). */
export function searchText(i: {
  label: string; subfamily: string; family: string; norm: string | null; diameter: number | null; length: number | null; material: string | null; finish: string | null;
}): string {
  const syn: Record<string, string> = {
    "DIN 933": "vis tête hexagonale TH H", "DIN 912": "vis tête cylindrique six pans creux CHC BTR",
    "DIN 7991": "vis tête fraisée six pans creux FHC", "DIN 934": "écrou hexagonal HU", "DIN 985": "écrou frein nylstop",
    "DIN 125": "rondelle plate", "DIN 976": "tige filetée", "DIN 7504K": "vis autoforeuse autoperceuse bardage EPDM",
  };
  const parts = [i.label, i.family, i.subfamily, i.norm ?? "", i.norm ? syn[i.norm] ?? "" : "",
    i.diameter ? `M${i.diameter} Ø${i.diameter}` : "", i.diameter && i.length ? `${i.diameter}x${i.length}` : "",
    i.material ?? "", i.finish ?? ""];
  return parts.filter(Boolean).join(" ");
}
