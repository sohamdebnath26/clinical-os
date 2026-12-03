import React from 'react';
import { TopBar, TopBarProps } from './TopBar';

export type NavbarProps = TopBarProps;

export const Navbar: React.FC<NavbarProps> = props => {
  return <TopBar {...props} />;
};
