'use strict';

/**
 * Título da janela da cópia de desenvolvimento.
 *
 * Em `npx electron .` o app.getName() devolve o "name" do package.json
 * ("madeireira-sol-nascente-dev"); empacotado, devolve o productName
 * ("Madeireira Sol Nascente DEV"). Os dois terminam em "dev" como palavra
 * própria, sem distinção de maiúsculas. O app real não termina assim e o
 * título dele fica como está.
 */
function isDevCopy(appName) {
  return /(?:^|[\s_-])dev$/i.test(String(appName || '').trim());
}

function windowTitleFor(appName, title) {
  return isDevCopy(appName) ? `${title} DEV` : title;
}

module.exports = { isDevCopy, windowTitleFor };
