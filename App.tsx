import { useCallback, useState } from 'react';
import Footer from './components/Footer';
import type { PreviewSite } from './components/LinkPreview';
import Header, { type MainView, type View } from './components/Header';
import PlayerBar from './components/PlayerBar';
import GeneratorView from './components/views/GeneratorView';
import HelpView from './components/views/HelpView';
import MetadataView from './components/views/MetadataView';
import NotesView from './components/views/NotesView';
import PartyView from './components/views/PartyView';
import SettingsView from './components/views/SettingsView';
import { useHealth } from './hooks/useHealth';
import { useIncomingUrl } from './hooks/useIncomingUrl';
import { useLocalFiles } from './hooks/useLocalFiles';
import { useNotes } from './hooks/useNotes';
import { usePlayer } from './hooks/usePlayer';
import { useSettings } from './hooks/useSettings';
import { useResolvedTheme } from './hooks/useTheme';
import { EMPTY_METADATA, type MetadataFields } from './types';

const App = () => {
  const [view, setView] = useState<View>('download');
  // The main tab to return to when Help, Notes and the other screens are closed.
  const [home, setHome] = useState<MainView>('download');
  const show = useCallback((next: View) => {
    if (next === 'download' || next === 'party') setHome(next);
    setView(next);
  }, []);
  const { settings, config, updateConfig, setTarget, reset, setRememberApiKey, exportText, importFrom } = useSettings();
  const { os, terminal } = settings;
  useIncomingUrl(
    useCallback(
      (url: string) => {
        updateConfig('url', url);
        show('download');
      },
      [updateConfig, show],
    ),
  );
  const { health, reload: reloadHealth } = useHealth();
  const container = Boolean(health);
  const player = usePlayer();
  // Kept here so files you opened stay open while you switch tabs.
  const localFiles = useLocalFiles();
  const notes = useNotes(health);
  // A link another tab asked to have run; the Download tab starts it once and clears this.
  const [runRequest, setRunRequest] = useState<string | null>(null);
  // Sites whose own player may be shown for a link. Memory only: a reload asks again.
  const [previewSites, setPreviewSites] = useState<PreviewSite[]>([]);
  const resolvedTheme = useResolvedTheme(config.theme);
  // Kept here so the AI Metadata tab keeps its content while you switch tabs.
  const [metadata, setMetadata] = useState<MetadataFields>(EMPTY_METADATA);
  const [inputFilename, setInputFilename] = useState('input.mp4');

  return (
    <div
      className={`min-h-screen flex flex-col ${resolvedTheme === 'dark' ? 'bg-gradient-to-br from-violet-950/25 via-violet-950/25 to-violet-600/25' : 'bg-gradient-to-br from-violet-950 via-violet-950 to-violet-600'} text-violet-100 font-sans selection:bg-blue-500/30`}
    >
      <div className="w-full flex-1 max-w-4xl mx-auto px-4 py-6 sm:py-12 md:py-20">
        <Header view={view} home={home} setView={show} hasConfirmedInstall={config.hasConfirmedInstall} container={container} />
        <main>
          {view === 'help' && (
            <HelpView
              container={container}
              os={os}
              onConfirmInstall={() => {
                updateConfig('hasConfirmedInstall', true);
                show('download');
              }}
            />
          )}
          {view === 'settings' && (
            <SettingsView
              container={container}
              downloadFolder={health?.hostDownloadDir ?? health?.downloadDir ?? null}
              config={config}
              updateConfig={updateConfig}
              os={os}
              terminal={terminal}
              setTarget={setTarget}
              rememberApiKey={settings.rememberApiKey}
              setRememberApiKey={setRememberApiKey}
              onReset={reset}
              exportText={exportText}
              backup={health?.backup ? { folder: health.hostBackupDir ?? null } : null}
              importFrom={importFrom}
            />
          )}
          {view === 'metadata' && (
            <MetadataView
              config={config}
              updateConfig={updateConfig}
              os={os}
              terminal={terminal}
              metadata={metadata}
              setMetadata={setMetadata}
              inputFilename={inputFilename}
              setInputFilename={setInputFilename}
            />
          )}
          {view === 'notes' && (
            <NotesView
              notes={notes}
              onUse={(url) => {
                updateConfig('url', url);
                show('download');
              }}
              onRun={
                health?.ok && health.loggedIn
                  ? (url) => {
                      updateConfig('url', url);
                      updateConfig('downloadMode', 'run');
                      setRunRequest(url);
                      show('download');
                    }
                  : undefined
              }
            />
          )}
          {view === 'download' && (
            <GeneratorView
              config={config}
              updateConfig={updateConfig}
              os={os}
              terminal={terminal}
              health={health}
              reloadHealth={reloadHealth}
              player={player}
              runRequest={runRequest}
              onRunRequestHandled={() => setRunRequest(null)}
              previewSites={previewSites}
              setPreviewSites={setPreviewSites}
            />
          )}
          {view === 'party' && <PartyView health={health} reloadHealth={reloadHealth} player={player} localFiles={localFiles} />}
        </main>
        <Footer />
      </div>
      <PlayerBar player={player} />
    </div>
  );
};

export default App;
