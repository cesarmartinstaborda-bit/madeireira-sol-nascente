import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { isDevCopy, windowTitleFor } = require('../../electron/windowTitle.js') as {
  isDevCopy: (appName: string) => boolean;
  windowTitleFor: (appName: string, title: string) => string;
};

describe('título da janela', () => {
  it('na cópia DEV acrescenta o sufixo, rodando com electron . ou empacotada', () => {
    expect(windowTitleFor('madeireira-sol-nascente-dev', 'Madereira S N')).toBe('Madereira S N DEV');
    expect(windowTitleFor('Madeireira Sol Nascente DEV', 'Madereira S N')).toBe('Madereira S N DEV');
  });

  it('no app real mantém o título como está', () => {
    expect(windowTitleFor('madeireira-sol-nascente', 'Madereira S N')).toBe('Madereira S N');
    expect(windowTitleFor('Madeireira Sol Nascente', 'Madereira S N')).toBe('Madereira S N');
    expect(isDevCopy('madeireira-sol-nascente')).toBe(false);
    expect(isDevCopy('Madeireira Sol Nascente')).toBe(false);
  });

  it('só reconhece "dev" como palavra final', () => {
    expect(isDevCopy('Electron')).toBe(false);
    expect(isDevCopy('appdev')).toBe(false);
    expect(isDevCopy('')).toBe(false);
  });
});
