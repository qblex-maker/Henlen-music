import { ArrowUpRight, Check, Copy, Folder, FolderPlus, Globe2, HardDrive, Moon, RefreshCw, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import { languageNames, type Translations } from '../i18n';
import type { Language, PlayerState, Theme } from '../types';

interface Props {
  t: Translations;
  state: PlayerState;
  folders: string[];
  scanning: boolean;
  desktop: boolean;
  onLanguage: (language: Language) => void;
  onTheme: (theme: Theme) => void;
  addLabel: string;
  onAddFolder: () => void;
  onRescan: () => void;
  onRemoveFolder: (folder: string) => void;
  onTelegram: () => void;
  onCopyLink: () => void;
}

export function Settings({ t, state, folders, scanning, desktop, addLabel, onLanguage, onTheme, onAddFolder, onRescan, onRemoveFolder, onTelegram, onCopyLink }: Props) {
  return (
    <div className="settings-page">
      <div className="page-heading">
        <span className="section-kicker">HEŇ. / {t.settings.toUpperCase()}</span>
        <h1>{t.settings}</h1>
      </div>
      <div className="settings-content">
        <div className="settings-label">{t.general}</div>
        <section className="setting-section">
          <div className="setting-intro"><span className="setting-icon"><Globe2 size={19} /></span><div><h2>{t.language}</h2><p>{t.languageDesc}</p></div></div>
          <div className="language-options" role="group" aria-label={t.language}>
            {(Object.keys(languageNames) as Language[]).map((language) => <button key={language} className={`language-option ${state.language === language ? 'selected' : ''}`} onClick={() => onLanguage(language)} aria-pressed={state.language === language}><span>{languageNames[language]}</span>{state.language === language && <Check size={15} />}</button>)}
          </div>
        </section>
        <section className="setting-section">
          <div className="setting-intro"><span className="setting-icon"><Sun size={19} /></span><div><h2>{t.appearance}</h2><p>{t.appearanceDesc}</p></div></div>
          <div className="theme-options" role="group" aria-label={t.appearance}>
            <button className={`theme-option ${state.theme === 'dark' ? 'selected' : ''}`} onClick={() => onTheme('dark')} aria-pressed={state.theme === 'dark'}><span className="theme-preview dark-preview"><Moon size={17} /></span><span>{t.dark}</span>{state.theme === 'dark' && <Check size={15} />}</button>
            <button className={`theme-option ${state.theme === 'light' ? 'selected' : ''}`} onClick={() => onTheme('light')} aria-pressed={state.theme === 'light'}><span className="theme-preview light-preview"><Sun size={17} /></span><span>{t.light}</span>{state.theme === 'light' && <Check size={15} />}</button>
          </div>
        </section>

        <div className="settings-label following-label">{t.musicSources}</div>
        <section className="setting-section">
          <div className="setting-intro"><span className="setting-icon"><HardDrive size={19} /></span><div><h2>{t.folders}</h2><p>{t.foldersDesc}</p></div></div>
          <div className="folder-list">
            {folders.length ? folders.map((folder) => <div className="folder-row" key={folder}><Folder size={17} /><span title={folder}>{folder}</span><button className="icon-button" onClick={() => onRemoveFolder(folder)} aria-label={t.removeFolder} title={t.removeFolder}><Trash2 size={16} /></button></div>) : <p className="muted-line">{t.noFolders}</p>}
          </div>
          <div className="setting-actions"><button className="secondary-button" onClick={onAddFolder} disabled={scanning}><FolderPlus size={16} />{addLabel}</button>{desktop && folders.length > 0 && <button className="text-button" onClick={onRescan} disabled={scanning}><RefreshCw size={15} />{t.rescan}</button>}</div>
          {!desktop && <p className="setting-note">{t.browserHint}</p>}
        </section>
        <section className="privacy-line"><ShieldCheck size={18} /><div><strong>{t.privacy}</strong><p>{t.privacyDesc}</p></div></section>

        <div className="settings-label following-label">{t.support}</div>
        <section className="setting-section contact-section">
          <div className="setting-intro"><span className="setting-icon telegram-icon"><ArrowUpRight size={19} /></span><div><h2>{t.contact}</h2><p>{t.contactDesc}</p></div></div>
          <div className="contact-actions"><button className="secondary-button" onClick={onTelegram}>@qblex <ArrowUpRight size={15} /></button><button className="icon-button copy-button" onClick={onCopyLink} aria-label={t.copyLink} title={t.copyLink}><Copy size={16} /></button></div>
          <p className="setting-note">{t.telegramNotice}</p>
        </section>
        <div className="settings-bottom"><span>heň. <small>1.0</small></span><span>{t.localOnly}</span></div>
      </div>
    </div>
  );
}