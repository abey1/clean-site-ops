import {
  Building2,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Ellipsis,
  FileWarning,
  History,
  Home,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Boxes,
  Package,
  PackageCheck,
  ScanQrCode,
  Settings,
  Shield,
  UserPlus,
  UserRoundCheck,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import type { MembershipChoice } from "../sign-in/types";
import type { WorkspaceSection } from "./RoleWorkspace";

export type NavigationRole = MembershipChoice["role"];

export type WorkspaceNavItem = {
  id: WorkspaceSection;
  label: string;
  mobileLabel: string;
  icon: LucideIcon;
  roles: readonly NavigationRole[];
};

export type MobilePrimaryItem =
  | {
      kind: "section";
      id: WorkspaceSection;
      label: string;
      icon: LucideIcon;
    }
  | {
      kind: "scan";
      id: "scan";
      label: string;
      icon: LucideIcon;
    }
  | {
      kind: "more";
      id: "more";
      label: string;
      icon: LucideIcon;
    };

const OWNER_ITEMS: WorkspaceNavItem[] = [
  { id: "home", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard, roles: ["Owner"] },
  { id: "sites", label: "Sites", mobileLabel: "Sites", icon: MapPin, roles: ["Owner"] },
  { id: "employees", label: "Employees", mobileLabel: "People", icon: Users, roles: ["Owner"] },
  { id: "attendance", label: "Attendance", mobileLabel: "Attendance", icon: ClipboardCheck, roles: ["Owner"] },
  { id: "reports", label: "Cleaning reports", mobileLabel: "Reports", icon: FileWarning, roles: ["Owner"] },
  { id: "supplies", label: "Supplies", mobileLabel: "Supplies", icon: Package, roles: ["Owner"] },
  { id: "equipment", label: "Equipment", mobileLabel: "Equipment", icon: Wrench, roles: ["Owner"] },
  { id: "inspections", label: "Inspections", mobileLabel: "Inspections", icon: ClipboardList, roles: ["Owner"] },
  { id: "messages", label: "Messages", mobileLabel: "Messages", icon: MessageSquare, roles: ["Owner"] },
  { id: "audit", label: "Audit history", mobileLabel: "Audit history", icon: History, roles: ["Owner"] },
  { id: "billing", label: "Billing", mobileLabel: "Billing", icon: Shield, roles: ["Owner"] },
  { id: "business", label: "Business settings", mobileLabel: "Business settings", icon: Building2, roles: ["Owner"] },
];

const SUPERVISOR_ITEMS: WorkspaceNavItem[] = [
  { id: "home", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard, roles: ["Supervisor"] },
  { id: "sites", label: "My sites", mobileLabel: "My sites", icon: MapPin, roles: ["Supervisor"] },
  { id: "employees", label: "Cleaners", mobileLabel: "Cleaners", icon: Users, roles: ["Supervisor"] },
  { id: "attendance", label: "Attendance", mobileLabel: "Attendance", icon: ClipboardCheck, roles: ["Supervisor"] },
  { id: "reports", label: "Cleaning reports", mobileLabel: "Reports", icon: FileWarning, roles: ["Supervisor"] },
  { id: "supplies", label: "Supply requests", mobileLabel: "Supplies", icon: Package, roles: ["Supervisor"] },
  { id: "equipment", label: "Equipment", mobileLabel: "Equipment", icon: Wrench, roles: ["Supervisor"] },
  { id: "inspections", label: "Inspections", mobileLabel: "Inspections", icon: ClipboardList, roles: ["Supervisor"] },
  { id: "messages", label: "Messages", mobileLabel: "Messages", icon: MessageSquare, roles: ["Supervisor"] },
];

const RECEPTIONIST_ITEMS: WorkspaceNavItem[] = [
  { id: "home", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard, roles: ["Receptionist"] },
  { id: "sites", label: "Sites", mobileLabel: "Sites", icon: MapPin, roles: ["Receptionist"] },
  { id: "supervisors", label: "Supervisors", mobileLabel: "Supervisors", icon: UserRoundCheck, roles: ["Receptionist"] },
  { id: "cleaners", label: "Cleaners", mobileLabel: "Cleaners", icon: Users, roles: ["Receptionist"] },
  { id: "employees", label: "Staff invitations", mobileLabel: "Staff", icon: UserPlus, roles: ["Receptionist"] },
  { id: "attendance", label: "Attendance", mobileLabel: "Attendance", icon: ClipboardCheck, roles: ["Receptionist"] },
  { id: "supplies", label: "Supply requests", mobileLabel: "Requests", icon: Package, roles: ["Receptionist"] },
  { id: "catalogue", label: "Supplies catalogue", mobileLabel: "Catalogue", icon: Boxes, roles: ["Receptionist"] },
  { id: "reports", label: "Cleaning reports", mobileLabel: "Reports", icon: FileWarning, roles: ["Receptionist"] },
  { id: "equipment", label: "Equipments", mobileLabel: "Equipments", icon: Wrench, roles: ["Receptionist"] },
  { id: "inspections", label: "Inspection history", mobileLabel: "Inspections", icon: ClipboardList, roles: ["Receptionist"] },
  { id: "audit", label: "Audit history", mobileLabel: "Audit history", icon: History, roles: ["Receptionist"] },
  { id: "messages", label: "Messages", mobileLabel: "Messages", icon: MessageSquare, roles: ["Receptionist"] },
];

const CLEANER_ITEMS: WorkspaceNavItem[] = [
  { id: "home", label: "Home", mobileLabel: "Home", icon: Home, roles: ["Cleaner"] },
  { id: "scan", label: "Scan QR", mobileLabel: "Scan QR", icon: ScanQrCode, roles: ["Cleaner"] },
  { id: "sites", label: "My sites", mobileLabel: "My sites", icon: MapPin, roles: ["Cleaner"] },
  { id: "attendance", label: "My attendance", mobileLabel: "History", icon: ClipboardCheck, roles: ["Cleaner"] },
  { id: "supplies", label: "Request supplies", mobileLabel: "Supplies", icon: Package, roles: ["Cleaner"] },
  { id: "equipment", label: "Report a fault", mobileLabel: "Faults", icon: Wrench, roles: ["Cleaner"] },
  { id: "inspections", label: "Inspections", mobileLabel: "Inspections", icon: ClipboardList, roles: ["Cleaner"] },
  { id: "messages", label: "Messages", mobileLabel: "Messages", icon: MessageSquare, roles: ["Cleaner"] },
];

export const ACCOUNT_NAV_ITEM: WorkspaceNavItem = {
  id: "account",
  label: "Account settings",
  mobileLabel: "Account settings",
  icon: Settings,
  roles: ["Owner", "Supervisor", "Receptionist", "Cleaner"],
};

export function workspaceItemsFor(role: NavigationRole): WorkspaceNavItem[] {
  if (role === "Owner") return OWNER_ITEMS;
  if (role === "Supervisor") return SUPERVISOR_ITEMS;
  if (role === "Receptionist") return RECEPTIONIST_ITEMS;
  return CLEANER_ITEMS;
}

export function usesMobileBottomNavigation(role: NavigationRole): boolean {
  return role === "Owner" || role === "Supervisor" || role === "Cleaner" || role === "Receptionist";
}

export function mobilePrimaryItems(role: NavigationRole, scanAvailable: boolean): MobilePrimaryItem[] {
  if (role === "Owner") {
    return [
      { kind: "section", id: "home", label: "Home", icon: Home },
      { kind: "section", id: "sites", label: "Sites", icon: MapPin },
      { kind: "section", id: "employees", label: "People", icon: Users },
      { kind: "section", id: "reports", label: "Reports", icon: ChartColumn },
      { kind: "more", id: "more", label: "More", icon: Ellipsis },
    ];
  }
  if (role === "Supervisor") {
    return [
      { kind: "section", id: "home", label: "Home", icon: Home },
      { kind: "section", id: "sites", label: "My sites", icon: MapPin },
      scanAvailable
        ? { kind: "scan", id: "scan", label: "Scan QR", icon: ScanQrCode }
        : { kind: "section", id: "attendance", label: "Attendance", icon: ClipboardCheck },
      { kind: "section", id: "employees", label: "Cleaners", icon: Users },
      { kind: "more", id: "more", label: "More", icon: Ellipsis },
    ];
  }
  if (role === "Cleaner") {
    return [
      { kind: "section", id: "home", label: "Home", icon: Home },
      { kind: "section", id: "sites", label: "My sites", icon: MapPin },
      { kind: "scan", id: "scan", label: "Scan QR", icon: ScanQrCode },
      { kind: "section", id: "attendance", label: "History", icon: History },
      { kind: "more", id: "more", label: "More", icon: Ellipsis },
    ];
  }
  if (role === "Receptionist") {
    return [
      { kind: "section", id: "home", label: "Home", icon: Home },
      { kind: "section", id: "supplies", label: "Requests", icon: PackageCheck },
      { kind: "section", id: "catalogue", label: "Catalogue", icon: Package },
      { kind: "section", id: "employees", label: "Staff", icon: UserPlus },
      { kind: "more", id: "more", label: "More", icon: Ellipsis },
    ];
  }
  return [];
}

export function mobileMoreItems(role: NavigationRole, scanAvailable: boolean): WorkspaceNavItem[] {
  const primary = new Set(
    mobilePrimaryItems(role, scanAvailable)
      .filter((item) => item.kind === "section")
      .map((item) => item.id),
  );
  return workspaceItemsFor(role).filter((item) => item.id !== "scan" && !primary.has(item.id));
}

export function moreItemIsActive(role: NavigationRole, section: WorkspaceSection, scanAvailable: boolean): boolean {
  if (section === "scan") return false;
  if (section === "account") return true;
  return mobileMoreItems(role, scanAvailable).some((item) => item.id === section);
}
