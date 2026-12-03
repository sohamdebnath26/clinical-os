import React from 'react';
import { Dock } from './Dock';

export type NavRoute =
  | 'dashboard'
  | 'patients'
  | 'appointments'
  | 'prescriptions'
  | 'messages'
  | 'revenue'
  | 'image-analyzer'
  | 'ai-assistant'
  | 'settings';

export interface SidebarProps {
  currentRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenWalkIn?: () => void;
  onOpenAIAssistant?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  queueCount?: number;
  unreadMessagesCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = props => {
  return <Dock {...props} />;
};
