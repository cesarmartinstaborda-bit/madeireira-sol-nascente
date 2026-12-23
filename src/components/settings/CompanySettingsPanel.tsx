import { Building2 } from 'lucide-react';
import { SettingFeedback } from './SettingRow';
import { maskCNPJ } from '../../utils/formatters';
import type { useSettingsController } from './useSettingsController';

type Props = {
  model: Pick<ReturnType<typeof useSettingsController>,
    'activeTab'
    | 'customLogo'
    | 'fileInputRef'
    | 'handleLogoSelect'
    | 'handleRemoveLogo'
    | 'handleSaveCompany'
    | 'companyName'
    | 'setCompanyName'
    | 'companyCnpj'
    | 'setCompanyCnpj'
    | 'companyCity'
    | 'setCompanyCity'
    | 'companyState'
    | 'setCompanyState'
    | 'BRAZILIAN_UFS'
    | 'companyFeedback'
    | 'companyError'
  >;
};

export function CompanySettingsPanel({ model }: Props) {
  const {
    activeTab,
    customLogo,
    fileInputRef,
    handleLogoSelect,
    handleRemoveLogo,
    handleSaveCompany,
    companyName,
    setCompanyName,
    companyCnpj,
    setCompanyCnpj,
    companyCity,
    setCompanyCity,
    companyState,
    setCompanyState,
    BRAZILIAN_UFS,
    companyFeedback,
    companyError,
  } = model;
  return <>{activeTab === 'EMPRESA' && (
        <div className="sheet overflow-hidden">
          <h2 className="sheet-heading">Identidade visual da empresa</h2>
          <div className="setting-row">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-20 h-20 shrink-0 rounded-field bg-fill flex items-center justify-center p-2 overflow-hidden">
                {customLogo ? (
                  <img
                    src={customLogo}
                    alt="Logo da Empresa"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-fg-secondary">
                    <Building2 className="w-7 h-7" aria-hidden="true" />
                    <span className="text-small mt-1">Padrão</span>
                  </div>
                )}
              </div>
              <div className="setting-text">
                <span className="setting-label">Logotipo</span>
                <span className="setting-desc">Logotipo exibido no cabeçalho e na navegação lateral.</span>
                <span className="setting-desc">Formatos aceitos: PNG, JPG ou WEBP. Tamanho máximo: 250 KB.</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                onChange={handleLogoSelect}
                className="hidden"
              />
              <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary">
                {customLogo ? 'Substituir logo' : 'Enviar imagem da logo'}
              </button>
              {customLogo && (
                <button type="button" onClick={handleRemoveLogo} className="btn-secondary">
                  Remover logo
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveCompany}>
            <h2 className="sheet-heading border-t border-divider-strong">Dados da empresa</h2>
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="company-name" className="field-label">Nome da empresa / razão social *</label>
                <input
                  id="company-name"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: Madeireira Sol Nascente"
                  className="field"
                />
              </div>

              <div>
                <label htmlFor="company-cnpj" className="field-label">
                  CNPJ <span className="text-fg-secondary font-normal">(opcional)</span>
                </label>
                <input
                  id="company-cnpj"
                  type="text"
                  value={companyCnpj}
                  onChange={(e) => setCompanyCnpj(maskCNPJ(e.target.value))}
                  placeholder="00.000.000/0000-00"
                  maxLength={18}
                  className="field"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 md:col-span-2">
                <div className="col-span-2">
                  <label htmlFor="company-city" className="field-label">
                    Cidade <span className="text-fg-secondary font-normal">(opcional)</span>
                  </label>
                  <input
                    id="company-city"
                    type="text"
                    value={companyCity}
                    onChange={(e) => setCompanyCity(e.target.value)}
                    placeholder="Ex: Telêmaco Borba"
                    className="field"
                  />
                </div>

                <div>
                  <label htmlFor="company-uf" className="field-label">UF</label>
                  <select
                    id="company-uf"
                    value={companyState}
                    onChange={(e) => setCompanyState(e.target.value)}
                    className="field field-select"
                  >
                    {BRAZILIAN_UFS.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="setting-footer">
              <SettingFeedback message={companyError || companyFeedback} error={Boolean(companyError)} />
              <button type="submit" className="btn-primary">
                Salvar alterações
              </button>
            </div>
          </form>
        </div>
      )}</>;
}
