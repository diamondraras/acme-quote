import { Mail, MessageCircle, Smartphone, Phone, Keyboard, Webhook } from "lucide-react";
import { channelKind } from "@/src/ui";

const ICONS = { email: Mail, whatsapp: MessageCircle, sms: Smartphone, phone: Phone, manual: Keyboard, webhook: Webhook };
export default function ChannelIcon({ channel }: { channel: string }) {
  const Icon = ICONS[channelKind(channel)];
  return <Icon aria-hidden />;
}
