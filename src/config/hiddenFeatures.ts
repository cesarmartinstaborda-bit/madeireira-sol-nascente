// OCULTO-GOOGLE-DRIVE: o dono não usa Google nem Drive. A interface do Google
// Drive e o envio automático de PDFs ficam desligados, mas o código continua
// no lugar (login, reconexão da sessão e sincronização com o Firestore
// dependem dele). Para religar, troque estas constantes para true e devolva os
// escopos do Drive em src/utils/googleAuth.ts e electron.js (hoje o login não os pede).
// Todos os pontos desligados estão marcados com "OCULTO-GOOGLE-DRIVE".

/** Cápsula do Google Drive na faixa superior e aba "Google Drive" em Configurações. */
export const GOOGLE_DRIVE_UI_VISIBLE = false;

/** Cópia automática ao Drive de cada PDF gerado, e o aviso que vem depois dela. */
export const GOOGLE_DRIVE_PDF_AUTOUPLOAD = false;
