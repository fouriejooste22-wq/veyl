import { PageHeader } from "@/components/shell/AppShell";
import { SettingsPage } from "@/components/settings/SettingsPage";
export const metadata = { title: "Settings" };
export default function Settings() { return (<><PageHeader title="Settings" subtitle="Preferences, fuel policy, simulator workflow, data sources and account." /><SettingsPage /></>); }
