import React, { useState, useEffect } from 'react';
import { TableType } from '../types';
import { formatBRL } from '../utils/formatters';
import { amountToneClass } from '../utils/amountColor';
import { Download, Wallet } from 'lucide-react';
import { User } from 'firebase/auth';
import { initAuth, googleSignIn, googleSignOut, getCurrentGoogleUser } from '../utils/googleAuth';
import { GoogleSignInButton } from './GoogleSignInButton';
import { TopBarTarget } from './shell/TopBar';
import { TopBarGlass } from './shell/GlassSurface';
import { showsBalanceStat } from './shell/screenRoutes';
import { GOOGLE_DRIVE_UI_VISIBLE } from '../config/hiddenFeatures';

interface HeaderProps {
  activeTable: TableType;
  onExportCSV: () => void;
  klabinBalance: number;
  onOpenSettingsTab?: (tab: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTable,
  onExportCSV,
  klabinBalance,
  onOpenSettingsTab,
}) => {
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentGoogleUser());
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(false);
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const unsub = initAuth(
      (u, t) => {
        setGoogleUser(u);
        setGoogleToken(t);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
      }
    );
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setIsAuthLoading(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        setGoogleToken(res.accessToken);
      }
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        console.warn('Google Sign In:', err?.message || err);
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await googleSignOut();
      setGoogleUser(null);
      setGoogleToken(null);
    } catch (err) {
      console.warn('Google Sign Out:', err);
    }
  };

  const canExport = activeTable !== 'Dashboard' && activeTable !== 'Configuracoes' && activeTable !== 'Historico';

  return (
    <header className="topbar" ref={setHeaderEl}>
      <TopBarGlass header={headerEl} />
      <div className="topbar-start">
        <TopBarTarget side="start" />
      </div>

      <div className="topbar-end">
        <TopBarTarget side="end" />

        {/* OCULTO-GOOGLE-DRIVE: cápsula escondida; o initAuth acima continua rodando (reconexão da sessão). */}
        {GOOGLE_DRIVE_UI_VISIBLE && (
          <GoogleSignInButton
            user={googleUser}
            token={googleToken}
            isLoading={isAuthLoading}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            compact={true}
            buttonText="Google Drive"
          />
        )}

        {/* Klabin Free Balance — na tela Klabin o saldo já aparece no número de destaque */}
        {!showsBalanceStat(activeTable) && (
          <div className="capsule floating-surface">
            <Wallet className="w-4 h-4 text-fg-secondary" />
            <span className="text-fg-secondary">Saldo Livre Klabin</span>
            <span className={amountToneClass(klabinBalance, 'saldo') || 'text-fg'}>{formatBRL(klabinBalance)}</span>
          </div>
        )}

        {/* Export CSV Button if applicable */}
        {canExport && (
          <button
            type="button"
            onClick={onExportCSV}
            className="capsule floating-surface"
            title="Exportar dados da tabela para CSV"
          >
            <Download className="w-4 h-4 text-fg-secondary" />
            <span>CSV</span>
          </button>
        )}
      </div>
    </header>
  );
};
