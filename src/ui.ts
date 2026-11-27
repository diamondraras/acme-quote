/** Plain-language labels shared by the UI. */
export const STATUS_LABEL: Record<string, string> = {
  awaiting_review: "À valider", awaiting_manager: "Chez Marc", approved: "Validé", rejected: "Refusé", error: "Erreur", running: "En cours",
};

export const NODE_INFO: Record<string, { title: string; help: string }> = {
  ingest_normalize: { title: "Lecture du message", help: "Identifie le client et le commercial" },
  cache_lookup: { title: "Demande déjà vue ?", help: "Réutilise une lecture déjà validée par l'équipe" },
  parse_rules: { title: "Lecture automatique", help: "Repère produits, dimensions, matières et quantités" },
  extract_llm: { title: "Lecture par l'IA", help: "Appelée seulement quand la lecture automatique doute" },
  resolve_history: { title: "Historique du client", help: "« Comme la dernière fois », « même tarif »" },
  catalog_rag: { title: "Recherche dans le catalogue", help: "Trouve l'article chez les 3 fournisseurs" },
  select_supplier: { title: "Choix du fournisseur", help: "Le moins cher en stock, sinon le plus rapide" },
  pricing: { title: "Calcul du prix", help: "Marge habituelle du client, volume, urgence" },
  policy_route: { title: "Règles Acme", help: "Plancher 10 %, validation de Marc si nécessaire" },
  draft_quote: { title: "Réponse préparée", help: "Brouillon que le commercial enverra lui-même" },
  human_review: { title: "Validation du commercial", help: "Valider, corriger ou refuser" },
  manager_review: { title: "Validation de Marc", help: "Marge sous 15 %, plus de 5 000 € HT ou alignement concurrent" },
  finalize: { title: "Devis enregistré", help: "Prêt pour SAP, la lecture validée est mémorisée" },
};

export const ALL_NODES = Object.keys(NODE_INFO);

export function channelKind(ch: string): "email" | "whatsapp" | "sms" | "phone" | "manual" | "webhook" {
  const c = ch.toLowerCase();
  if (c.includes("whatsapp")) return "whatsapp";
  if (c.includes("sms")) return "sms";
  if (c.includes("mail")) return "email";
  if (c.includes("télé") || c.includes("tele")) return "phone";
  if (c.includes("saisie") || c.includes("chat") || c.includes("manuel")) return "manual";
  return "webhook";
}

export const eur = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = (n: number | null | undefined, digits = 4) =>
  n == null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`;
export const pct = (n: number) => `${(n * 100).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
export const when = (d: Date | string) => {
  const x = new Date(d);
  const today = new Date();
  const sameDay = x.toDateString() === today.toDateString();
  return sameDay ? x.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : x.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};
