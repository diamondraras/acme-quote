"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, PenLine, Coins, Route, ClipboardCheck, Users, Boxes } from "lucide-react";

const MAIN = [
  { href: "/runs", label: "Demandes", icon: Inbox },
  { href: "/new", label: "Saisir une demande", icon: PenLine },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/catalogue", label: "Catalogue", icon: Boxes },
];
const MORE = [
  { href: "/couts", label: "Coûts IA", icon: Coins },
  { href: "/graph", label: "Fonctionnement", icon: Route },
  { href: "/eval", label: "Mesure de fiabilité", icon: ClipboardCheck },
];

export default function Nav() {
  const path = usePathname();
  const item = (l: (typeof MAIN)[number]) => (
    <Link key={l.href} href={l.href} className={path === l.href || (l.href !== "/" && path.startsWith(l.href + "/")) ? "on" : ""}>
      <l.icon aria-hidden /> {l.label}
    </Link>
  );
  return (
    <nav className="nav">
      {MAIN.map(item)}
      <div className="nav-label">Pilotage</div>
      {MORE.map(item)}
    </nav>
  );
}
