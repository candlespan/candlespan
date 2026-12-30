import { contextMenu, customMenuItem } from '../../../src/context-menu.ts';

export const menu = contextMenu();
export const help = customMenuItem({ name: 'help', label: 'Help', onPress() {} });
