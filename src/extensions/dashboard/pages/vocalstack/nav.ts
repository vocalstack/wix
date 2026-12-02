import { createContext, useContext } from 'react';

export type Nav = { path: string; search: string; go: (relativeUrl: string, replace?: boolean) => void; pageId: string };

export const NavContext = createContext<Nav>({ path: '/', search: '', go: () => undefined, pageId: '' });

export const useNav = () => useContext(NavContext);
